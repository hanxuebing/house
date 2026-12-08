param([ValidateRange(1024,65535)][int]$Port=4177)
$ErrorActionPreference='Stop'
$houseRoot=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$houseUrl='http://127.0.0.1:'+ $Port
function Test-HouseHealth {
  try {
    $houseResponse=Invoke-WebRequest -Uri ($houseUrl+'/api/health') -TimeoutSec 1 -NoProxy
    $houseHealth=$houseResponse.Content | ConvertFrom-Json
    return ($houseResponse.Headers['X-House-Runtime'] -contains 'vue3-ts-phaser' -and $houseHealth.ok -eq $true -and $houseHealth.model -eq 'typesafe/jev-latest' -and $houseHealth.keyStorage -eq 'none')
  } catch { return $false }
}
if(Test-HouseHealth){Write-Host ('Vue游戏服务已运行：'+$houseUrl);exit 0}
$houseListener=Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
if($houseListener){throw ('端口'+$Port+'已被其他服务占用。请用 -Port 指定其他端口；本脚本不会结束未知进程。')}
if(-not (Test-Path -LiteralPath (Join-Path $houseRoot 'node_modules'))){throw '尚未安装依赖。请在项目目录运行 pnpm install。'}
if(-not (Test-Path -LiteralPath (Join-Path $houseRoot 'frontend\game\dist\index.html'))){
  Push-Location $houseRoot
  try {
    if(Get-Command pnpm.cmd -ErrorAction SilentlyContinue){& pnpm.cmd run build:game}
    elseif(Get-Command npm.cmd -ErrorAction SilentlyContinue){& npm.cmd run build:game}
    elseif(Get-Command bun -CommandType Application -ErrorAction SilentlyContinue){& bun run build:game}
    else {throw '未找到包管理器。请安装 pnpm 后运行构建。'}
    if($LASTEXITCODE -ne 0){throw '构建失败，请检查以上错误。'}
  } finally { Pop-Location }
}
$houseNode=(Get-Command node -CommandType Application -ErrorAction Stop).Source
$houseEntry=Join-Path $houseRoot 'backend\game\index.ts'
$houseLogDir=Join-Path $houseRoot 'work'
New-Item -ItemType Directory -Path $houseLogDir -Force | Out-Null
$houseOldPort=$env:PORT
$houseOldHost=$env:HOST
try {
  $env:PORT=[string]$Port
  $env:HOST='127.0.0.1'
  $houseProcess=Start-Process -FilePath $houseNode -ArgumentList @('--import','tsx',('"'+$houseEntry+'"')) -WorkingDirectory $houseRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $houseLogDir 'server.stdout.log') -RedirectStandardError (Join-Path $houseLogDir 'server.stderr.log') -PassThru
} finally {
  $env:PORT=$houseOldPort
  $env:HOST=$houseOldHost
}
for($houseAttempt=0;$houseAttempt -lt 25;$houseAttempt++){
  if(Test-HouseHealth){
    Set-Content -LiteralPath (Join-Path $houseLogDir 'server.pid') -Value $houseProcess.Id
    Write-Host ('Vue游戏已在后台启动：'+$houseUrl)
    Write-Host '关闭这个窗口不会关闭游戏服务。日志位于 work 目录。'
    exit 0
  }
  $houseProcess.Refresh()
  if($houseProcess.HasExited){throw ('启动失败，请查看 '+(Join-Path $houseLogDir 'server.stderr.log'))}
  Start-Sleep -Milliseconds 200
}
throw ('服务尚未响应，请查看 '+(Join-Path $houseLogDir 'server.stderr.log'))
