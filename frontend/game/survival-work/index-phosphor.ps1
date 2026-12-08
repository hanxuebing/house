# Read-only PNG inspection. The source pixels are never resampled or rewritten.
param([string]$AssetDir = (Join-Path $PSScriptRoot '../public/survival/assets'))
Add-Type -AssemblyName System.Drawing
$alphaThreshold = 24
$definitions = @(
  @{File='phosphor-objects-v11.png'; Names=@('ruin-tower','ruin-block','ruin-hospital','ruin-factory','tarp-shelter','broken-shop','metro-entrance','abandoned-bus','barrel-stove','generator','radio','water-filter','supply-crates','medical-case','camp-cot','broken-lamp'); Animate=$false}
)
function Find-Cuts([int[]]$Projection, [string]$Label) {
  $length=$Projection.Length; $gaps=@(); $start=-1
  for($i=0;$i -le $length;$i++) {
    if($i -lt $length -and $Projection[$i] -eq 0) {
      if($start -lt 0){$start=$i}
    } elseif($start -ge 0) {
      if($start -gt 0 -and $i -lt $length -and $i-$start -ge 2) {
        $gaps+=@{Position=[int][math]::Floor(($start+$i)/2);Start=$start;End=$i-1}
      }
      $start=-1
    }
  }
  if($gaps.Count -lt 3){throw "Cannot find three complete transparent gutters in $Label"}
  $best=$null; $bestScore=[double]::PositiveInfinity
  for($a=0;$a -lt $gaps.Count-2;$a++) {
    for($b=$a+1;$b -lt $gaps.Count-1;$b++) {
      for($c=$b+1;$c -lt $gaps.Count;$c++) {
        $cuts=@(0,$gaps[$a].Position,$gaps[$b].Position,$gaps[$c].Position,$length)
        $valid=$true; $score=0.0
        for($part=1;$part -le 4;$part++) {
          if($cuts[$part]-$cuts[$part-1] -lt $length*.07){$valid=$false;break}
          if($part -lt 4){$score+=[math]::Pow(($cuts[$part]-$length*$part/4)/$length,2)}
        }
        if($valid -and $score -lt $bestScore){$bestScore=$score;$best=$cuts}
      }
    }
  }
  if($null -eq $best){throw "No safe four-cell partition in $Label"}
  for($i=1;$i -le 3;$i++) {
    if($Projection[$best[$i]-1] -gt 0 -or $Projection[$best[$i]] -gt 0){throw "Visible pixels cross a cut in $Label"}
  }
  return $best
}

$report = @()
foreach ($def in $definitions) {
  $full = Join-Path $AssetDir $def.File
  if (!(Test-Path -LiteralPath $full)) { throw "Missing active sprite sheet: $($def.File)" }
  $sourceHash=(Get-FileHash -LiteralPath $full -Algorithm SHA256).Hash.ToLowerInvariant()
  $bmp = [System.Drawing.Bitmap]::new((Resolve-Path -LiteralPath $full).Path)
  try {
    $w=$bmp.Width; $h=$bmp.Height; $records=@(); $visible=0; $clear=0
    $rows=[int[]]::new($h); $alphaMap=[byte[]]::new($w*$h)
    for($y=0;$y -lt $h;$y++){for($x=0;$x -lt $w;$x++){
      $alpha=$bmp.GetPixel($x,$y).A; $alphaMap[$y*$w+$x]=$alpha
      if($alpha -ge $alphaThreshold){$rows[$y]++;$visible++}elseif($alpha -eq 0){$clear++}
    }}
    $yCuts=@(Find-Cuts $rows "$($def.File) rows"); $rowXCuts=@()
    for($row=0;$row -lt 4;$row++) {
      $cols=[int[]]::new($w)
      for($y=$yCuts[$row];$y -lt $yCuts[$row+1];$y++) {
        for($x=0;$x -lt $w;$x++){if($alphaMap[$y*$w+$x] -ge $alphaThreshold){$cols[$x]++}}
      }
      $rowXCuts+=,@(Find-Cuts $cols "$($def.File) row $row columns")
    }
    for ($i=0; $i -lt 16; $i++) {
      $col=$i%4; $row=[math]::Floor($i/4)
      $left=$rowXCuts[$row][$col]; $right=$rowXCuts[$row][$col+1]
      $top=$yCuts[$row]; $bottom=$yCuts[$row+1]
      $minX=$right; $minY=$bottom; $maxX=-1; $maxY=-1
      for ($y=$top; $y -lt $bottom; $y++) { for ($x=$left; $x -lt $right; $x++) {
        $alpha=$alphaMap[$y*$w+$x]
        if ($alpha -ge $alphaThreshold) { if($x -lt $minX){$minX=$x};if($x -gt $maxX){$maxX=$x};if($y -lt $minY){$minY=$y};if($y -gt $maxY){$maxY=$y} }
      }}
      if($maxX -lt 0){throw "Empty sprite cell $i in $($def.File)"}
      $records+=@{Name=$def.Names[$i];X=$minX;Y=$minY;W=($maxX-$minX+1);H=($maxY-$minY+1);Row=$row;Cell=@{x=$left;y=$top;w=($right-$left);h=($bottom-$top)}}
    }
    if ($clear -lt ($w*$h*.05)) {throw "Sheet has no useful transparent padding: $($def.File)"}
    $frames=[ordered]@{}
    foreach($rec in $records){
      $sourceW=$rec.W; $sourceH=$rec.H
      if($def.Animate){$family=@($records | Where-Object {$_.Row -eq $rec.Row});$sourceW=($family.W | Measure-Object -Maximum).Maximum;$sourceH=($family.H | Measure-Object -Maximum).Maximum}
      $sourceY=if(($rec.Name -replace '-\d+$','') -in $def.TopFamilies){0}else{$sourceH-$rec.H}
      $frames[$rec.Name]=@{frame=@{x=$rec.X;y=$rec.Y;w=$rec.W;h=$rec.H};rotated=$false;trimmed=$true;spriteSourceSize=@{x=[int][math]::Floor(($sourceW-$rec.W)/2);y=$sourceY;w=$rec.W;h=$rec.H};sourceSize=@{w=$sourceW;h=$sourceH}}
    }
    $grid=@{alphaThreshold=$alphaThreshold;yCuts=$yCuts;rowXCuts=$rowXCuts;cutBoundaryPixels=0}
    $atlas=@{frames=$frames;meta=@{image=$def.File;size=@{w=$w;h=$h};scale='1';app='Ember read-only alpha index';sourceSha256=$sourceHash;grid=$grid}}
    $dest=Join-Path $AssetDir ($def.File -replace '\.png$','.json')
    if($def.PreserveAtlas -and (Test-Path -LiteralPath $dest)) {
      # Reuse existing atlases exactly. Check their bounds and bottom anchors
      # against this inspection, without rewriting their JSON or PNG sources.
      $existing=Get-Content -LiteralPath $dest -Raw | ConvertFrom-Json -AsHashtable
      if($existing.meta.image -ne $def.File -or $existing.meta.size.w -ne $w -or $existing.meta.size.h -ne $h -or $existing.frames.Count -ne 16){throw "Existing atlas does not match $($def.File)"}
      if($existing.meta.ContainsKey('sourceSha256') -and $existing.meta.sourceSha256 -ne $sourceHash){throw "Existing atlas source hash does not match $($def.File); use a new versioned asset name"}
      foreach($rec in $records) {
        $saved=$existing.frames[$rec.Name]; $expected=$frames[$rec.Name]
        if($null -eq $saved -or $saved.frame.x -gt $rec.X -or $saved.frame.y -gt $rec.Y -or $saved.frame.x+$saved.frame.w -lt $rec.X+$rec.W -or $saved.frame.y+$saved.frame.h -lt $rec.Y+$rec.H){throw "Existing atlas clips $($rec.Name) in $($def.File)"}
        if($saved.spriteSourceSize.y+$saved.frame.h -ne $saved.sourceSize.h -or $saved.sourceSize.w -ne $expected.sourceSize.w -or $saved.sourceSize.h -ne $expected.sourceSize.h){throw "Existing animation anchor mismatch: $($rec.Name)"}
      }
    } else {
      $atlas | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $dest -Encoding utf8
    }
    if((Get-FileHash -LiteralPath $full -Algorithm SHA256).Hash.ToLowerInvariant() -ne $sourceHash){throw "Source PNG changed during indexing: $($def.File)"}
    $report+=@{file=$def.File;width=$w;height=$h;frames=$records.Count;transparentPixels=$clear;visiblePixels=$visible;alphaThreshold=$alphaThreshold;sourceSha256=$sourceHash;rowXCuts=$rowXCuts;yCuts=$yCuts;cutBoundaryPixels=0;frameHeights=@($records.H)}
  } finally { $bmp.Dispose() }
}
$report | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $AssetDir 'inspection-phosphor-v11.json') -Encoding utf8
$report | Select-Object file,width,height,frames,transparentPixels | Format-Table
