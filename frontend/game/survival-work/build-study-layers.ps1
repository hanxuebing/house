param(
 [string]$SourcePath=(Join-Path $PSScriptRoot '../public/survival/assets/study-cuts-v1/scene.png'),
 [string]$OutputDirectory=(Join-Path $PSScriptRoot '../public/survival/assets/study-live-v1'),
 [ValidateRange(90,130)][int]$FlameBodyBoundary=112,
 [switch]$ReplaceOwnedOutput
)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
if(Test-Path -LiteralPath $OutputDirectory){
 if(Get-ChildItem -LiteralPath $OutputDirectory -Force | Select-Object -First 1){
  if(!$ReplaceOwnedOutput){throw 'Output directory is not empty. Use a new versioned directory; existing files are preserved.'}
  $studyExisting=Get-Content -LiteralPath (Join-Path $OutputDirectory 'layers.json') -Raw | ConvertFrom-Json
  if($studyExisting.version -ne 'study-live-v1'){throw 'Only this builder version can be replaced.'}
  $studyOwnedNames=@('base.png','person.png','stove-body.png','flame.png','layers.json')
  if(@($studyExisting.files).Count -ne 4 -or @($studyExisting.files.file | Sort-Object -Unique).Count -ne 4){throw 'A complete four-image receipt is required before replacement.'}
  if(Get-ChildItem -LiteralPath $OutputDirectory -Force | Where-Object {$_.Name -notin $studyOwnedNames}){throw 'Unknown output files are preserved; choose a new versioned directory.'}
  foreach($studyFile in $studyExisting.files){
   if($studyFile.file -notin $studyOwnedNames -or (Get-FileHash -LiteralPath (Join-Path $OutputDirectory $studyFile.file) -Algorithm SHA256).Hash.ToLowerInvariant() -ne $studyFile.sha256){throw 'An output has changed; preserving it instead of overwriting.'}
  }
  foreach($studyName in $studyOwnedNames){Remove-Item -LiteralPath (Join-Path $OutputDirectory $studyName)}
 }
}else{New-Item -ItemType Directory -Path $OutputDirectory | Out-Null}
$studySource=(Resolve-Path -LiteralPath $SourcePath).Path
$studyOutput=(Resolve-Path -LiteralPath $OutputDirectory).Path
Add-Type -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
public class StudyLayerReport {
 public int width,height,sourceNonOpaque,personPixels,warmPixels,flamePixels,bodyPixels;
 public int reconstructedDifferences,unchangedOutsideDifferences,flameOffWarmRemaining,flameOffBodyDifferences,flameOffDifferences;
 public int nearWarmHighlightsOutsideMask,removedColdCyanPixels;
 public int[] personBounds,stoveBounds,flameInkBounds,bodyInkBounds;
 public string mask;
}
public static class StudyLayerBuilder {
 static int[] Read(Bitmap bitmap){
  var data=bitmap.LockBits(new Rectangle(0,0,bitmap.Width,bitmap.Height),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
  try{var values=new int[bitmap.Width*bitmap.Height];for(int y=0;y<bitmap.Height;y++)Marshal.Copy(IntPtr.Add(data.Scan0,y*data.Stride),values,y*bitmap.Width,bitmap.Width);return values;}
  finally{bitmap.UnlockBits(data);}
 }
 static void Save(string path,int[] pixels,int width,int height){
  using(var bitmap=new Bitmap(width,height,PixelFormat.Format32bppArgb)){
   var data=bitmap.LockBits(new Rectangle(0,0,width,height),ImageLockMode.WriteOnly,PixelFormat.Format32bppArgb);
   try{for(int y=0;y<height;y++)Marshal.Copy(pixels,y*width,IntPtr.Add(data.Scan0,y*data.Stride),width);}finally{bitmap.UnlockBits(data);}
   bitmap.Save(path,ImageFormat.Png);
  }
 }
 static bool Warm(int argb){int r=(argb>>16)&255,g=(argb>>8)&255,b=argb&255;return r-b>=2&&g-b>=1&&r>=g*.96 || r>=190&&g>=190&&b>=190&&Math.Abs(r-g)<=8&&b<=Math.Min(r,g)+1;}
 static bool NearWarmHighlight(int argb){int r=(argb>>16)&255,g=(argb>>8)&255,b=argb&255;return r-b>=2&&g-b>=1&&r>=g*.96&&Math.Max(r,g)>=100;}
 static double Luma(int argb){return ((argb>>16)&255)*.2126+((argb>>8)&255)*.7152+(argb&255)*.0722;}
 static int Background(int[] source,int width,int y,int phase,bool person){
  int from=person?260:432,to=person?323:440,best=source[y*width+from];double minimum=1e9;var candidates=new int[to-from+1];int count=0;
  for(int x=from;x<=to;x++){int pixel=source[y*width+x],r=(pixel>>16)&255,g=(pixel>>8)&255,b=pixel&255;double light=Luma(pixel);
   if(!Warm(pixel)&&light<minimum){minimum=light;best=pixel;}
   if(!Warm(pixel)&&Math.Max(r,Math.Max(g,b))<=45)candidates[count++]=pixel;
  }
  return count>0?candidates[Math.Abs(phase)%count]:best;
 }
 static int[] Bounds(int[] pixels,int width,int height){int x0=width,y0=height,x1=-1,y1=-1;for(int y=0;y<height;y++)for(int x=0;x<width;x++)if(((uint)pixels[y*width+x]>>24)>0){x0=Math.Min(x0,x);y0=Math.Min(y0,y);x1=Math.Max(x1,x);y1=Math.Max(y1,y);}return x1<0?new int[]{0,0,0,0}:new int[]{x0,y0,x1-x0+1,y1-y0+1};}
 static int Over(int bottom,int top){uint a=(uint)top>>24;if(a==0)return bottom;if(a==255)return top;throw new InvalidOperationException("Layers intentionally use only exact opaque source pixels or transparent pixels.");}
 static int[] Compose(int[] basis,int[] person,int[] body,int[] flame,int width,int height){
  var result=(int[])basis.Clone();for(int y=0;y<232;y++)for(int x=0;x<108;x++){int i=(400+y)*width+324+x;result[i]=Over(result[i],person[y*108+x]);}
  for(int y=0;y<208;y++)for(int x=0;x<116;x++){int i=(427+y)*width+441+x;result[i]=Over(result[i],body[y*116+x]);if(flame!=null)result[i]=Over(result[i],flame[y*116+x]);}return result;
 }
 public static StudyLayerReport Build(string sourcePath,string output,int boundary){
  using(var sourceBitmap=new Bitmap(sourcePath)){
   int width=sourceBitmap.Width,height=sourceBitmap.Height;if(width!=967||height!=665)throw new InvalidOperationException("Expected the unscaled 967x665 scene crop.");
   var source=Read(sourceBitmap);var basis=(int[])source.Clone();var person=new int[108*232];var body=new int[116*208];var flame=new int[116*208];var mask=new bool[source.Length];
   var report=new StudyLayerReport();report.width=width;report.height=height;report.personBounds=new int[]{324,400,108,232};report.stoveBounds=new int[]{441,427,116,208};report.mask="(r-b >= 2 && g-b >= 1 && r >= g*0.96) OR (r,g,b >= 190 && abs(r-g) <= 8 && b <= min(r,g)+1); opaque source RGB copied unchanged; y < "+boundary+" flame, remaining warm pixels stove body";
   foreach(int pixel in source)if(((uint)pixel>>24)!=255)report.sourceNonOpaque++;if(report.sourceNonOpaque!=0)throw new InvalidOperationException("The scene must be fully opaque for exact normal-alpha reconstruction.");
   for(int y=0;y<232;y++)for(int x=0;x<108;x++){int i=(400+y)*width+324+x;person[y*108+x]=source[i];basis[i]=Background(source,width,400+y,x*7+y*3,true);report.personPixels++;}
   for(int y=0;y<208;y++)for(int x=0;x<116;x++){
    int i=(427+y)*width+441+x,pixel=source[i];if(!Warm(pixel)){if(NearWarmHighlight(pixel))report.nearWarmHighlightsOutsideMask++;continue;}
    int r=(pixel>>16)&255,g=(pixel>>8)&255,b=pixel&255;if(b-r>=6||b-g>=3)report.removedColdCyanPixels++;
    mask[i]=true;report.warmPixels++;basis[i]=Background(source,width,427+y,x*5+y*3,false);
    if(y<boundary){flame[y*116+x]=pixel;report.flamePixels++;}else{body[y*116+x]=pixel;report.bodyPixels++;}
   }
   if(report.flamePixels==0||report.bodyPixels==0)throw new InvalidOperationException("Both separate warm layers must have ink.");
   var reconstructed=Compose(basis,person,body,flame,width,height);var off=Compose(basis,person,body,null,width,height);
   for(int y=0;y<height;y++)for(int x=0;x<width;x++){
    int i=y*width+x;bool personArea=x>=324&&x<432&&y>=400&&y<632;
    if(reconstructed[i]!=source[i])report.reconstructedDifferences++;
    if(!personArea&&!mask[i]&&basis[i]!=source[i])report.unchangedOutsideDifferences++;
    if(off[i]!=source[i])report.flameOffDifferences++;
   }
   for(int y=0;y<208;y++)for(int x=0;x<116;x++){int local=y*116+x,i=(427+y)*width+441+x;if(flame[local]!=0&&Warm(off[i]))report.flameOffWarmRemaining++;if(body[local]!=0&&off[i]!=source[i])report.flameOffBodyDifferences++;}
   if(report.reconstructedDifferences!=0||report.unchangedOutsideDifferences!=0||report.flameOffWarmRemaining!=0||report.flameOffBodyDifferences!=0||report.removedColdCyanPixels!=0)throw new InvalidOperationException("Exact-pixel, cold-structure or independent-flame invariant failed.");
   report.flameInkBounds=Bounds(flame,116,208);report.bodyInkBounds=Bounds(body,116,208);
   Save(Path.Combine(output,"base.png"),basis,width,height);Save(Path.Combine(output,"person.png"),person,108,232);Save(Path.Combine(output,"stove-body.png"),body,116,208);Save(Path.Combine(output,"flame.png"),flame,116,208);
   // Validate decoded saved PNGs, not just the buffers used to create them.
   using(var b=new Bitmap(Path.Combine(output,"base.png")))using(var p=new Bitmap(Path.Combine(output,"person.png")))using(var s=new Bitmap(Path.Combine(output,"stove-body.png")))using(var f=new Bitmap(Path.Combine(output,"flame.png"))){
    var saved=Compose(Read(b),Read(p),Read(s),Read(f),width,height);for(int i=0;i<source.Length;i++)if(saved[i]!=source[i])throw new InvalidOperationException("Saved PNG reconstruction changed source ARGB.");
   }
   return report;
  }
 }
}
'@ -ReferencedAssemblies System.Drawing.Common,System.Drawing.Primitives,System.Private.Windows.GdiPlus,System.Private.Windows.Core
$studyReport=[StudyLayerBuilder]::Build($studySource,$studyOutput,$FlameBodyBoundary)
$studyFiles=@('base.png','person.png','stove-body.png','flame.png') | ForEach-Object { [ordered]@{file=$_;sha256=(Get-FileHash -LiteralPath (Join-Path $studyOutput $_) -Algorithm SHA256).Hash.ToLowerInvariant()} }
$studyManifest=[ordered]@{
 version='study-live-v1';source='study-cuts-v1/scene.png';sourceSha256=(Get-FileHash -LiteralPath $studySource -Algorithm SHA256).Hash.ToLowerInvariant();method='Exact original-color pixel extraction and warm-color masking. No resize, recolor, generation, resampling, shader or image-wide edit.';
 dimensions=@{w=967;h=665};person=@{file='person.png';x=324;y=400;w=108;h=232};stoveBody=@{file='stove-body.png';x=441;y=427;w=116;h=208};flame=@{file='flame.png';x=441;y=427;w=116;h=208;localBoundaryY=$FlameBodyBoundary};base=@{file='base.png';x=0;y=0;w=967;h=665};files=$studyFiles;validation=$studyReport
}
$studyManifest | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $studyOutput 'layers.json') -Encoding utf8
$studyReport | ConvertTo-Json -Depth 6
