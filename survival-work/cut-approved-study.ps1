param(
  [string]$Source = (Join-Path $PSScriptRoot '../public/survival/assets/phosphor-study-v11.png'),
  [string]$Destination = (Join-Path $PSScriptRoot '../public/survival/assets/study-cuts-v1')
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
if (-not ('StudyPixelCheck' -as [type])) {
  Add-Type -ReferencedAssemblies @([Drawing.Bitmap].Assembly.Location,[Drawing.Color].Assembly.Location) -TypeDefinition @'
using System.Drawing;
public static class StudyPixelCheck {
  public static int Differences(Bitmap source, Bitmap crop, int x, int y) {
    int count = 0;
    for (int j = 0; j < crop.Height; j++)
      for (int i = 0; i < crop.Width; i++)
        if (source.GetPixel(x + i, y + j).ToArgb() != crop.GetPixel(i, j).ToArgb()) count++;
    return count;
  }
}
'@
}
$studySource = (Resolve-Path -LiteralPath $Source).Path
$studyDestination = [IO.Path]::GetFullPath($Destination)
if (Test-Path -LiteralPath $studyDestination) { throw 'Destination already exists; choose a new directory to preserve previous crops.' }
$studyCuts = @(
  @{ name='scene'; x=41; y=157; w=967; h=665; label='原主场景'; background='original dark background' },
  @{ name='building'; x=498; y=162; w=510; h=660; label='主楼局部'; background='includes original overlapping stove and rubble' },
  @{ name='survivor'; x=365; y=557; w=108; h=232; label='人物局部'; background='original dark background' },
  @{ name='stove'; x=482; y=584; w=116; h=208; label='炉火局部'; background='original dark background and nearby structure' }
)
$studyBitmap = [Drawing.Bitmap]::new($studySource)
try {
  foreach ($cut in $studyCuts) {
    if ($cut.x -lt 0 -or $cut.y -lt 0 -or $cut.x+$cut.w -gt $studyBitmap.Width -or $cut.y+$cut.h -gt $studyBitmap.Height) { throw ('Crop exceeds source: '+$cut.name) }
  }
  [IO.Directory]::CreateDirectory($studyDestination) | Out-Null
  $studyResults = foreach ($cut in $studyCuts) {
    $rectangle = [Drawing.Rectangle]::new($cut.x,$cut.y,$cut.w,$cut.h)
    $image = $studyBitmap.Clone($rectangle,$studyBitmap.PixelFormat)
    $outputPath = Join-Path $studyDestination ($cut.name+'.png')
    try { $image.Save($outputPath,[Drawing.Imaging.ImageFormat]::Png) } finally { $image.Dispose() }
    $saved = [Drawing.Bitmap]::new($outputPath)
    try { $differences = [StudyPixelCheck]::Differences($studyBitmap,$saved,$cut.x,$cut.y) } finally { $saved.Dispose() }
    if ($differences -ne 0) { throw ('Crop pixels differ from approved source: '+$cut.name) }
    [ordered]@{name=$cut.name;label=$cut.label;file=($cut.name+'.png');rectangle=@{x=$cut.x;y=$cut.y;w=$cut.w;h=$cut.h};sha256=(Get-FileHash -LiteralPath $outputPath -Algorithm SHA256).Hash.ToLower();pixelDifferences=$differences;background=$cut.background}
  }
  $manifest = [ordered]@{
    source='phosphor-study-v11.png';sourceSha256=(Get-FileHash -LiteralPath $studySource -Algorithm SHA256).Hash.ToLower();sourceSize=@{w=$studyBitmap.Width;h=$studyBitmap.Height}
    method='Direct rectangular crop; no resizing, recoloring, filtering, generation, or background removal; decoded ARGB equality checked after saving.'
    status='Reference slices with original background; not transparent sprites or a game screenshot.'
    cuts=@($studyResults)
  }
  $manifest | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $studyDestination 'cuts.json') -Encoding utf8
  $manifest | ConvertTo-Json -Depth 8 -Compress
} finally { $studyBitmap.Dispose() }
