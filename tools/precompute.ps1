param([string]$Lib = "", [string]$Only = "")
# Pre-computes Daylit's light-pollution and population heat maps from data already in lib/.
# Usage:  powershell -ExecutionPolicy Bypass -File tools\precompute.ps1  [-Only light|pop]
if (-not $Lib) { $Lib = Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) "..\lib" }
$Lib = (Resolve-Path $Lib).Path
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

public static class Pre {
  public const int W = 1800, H = 900;          // 0.2 degree grid, 90N at the top
  const double KM_PX = 40075.0 / W;            // km per pixel along the equator

  // read an image, average it down to W x H luminance (0..1, roughly linear light)
  public static double[] LoadLum(string path) {
    var bmp = new Bitmap(path);
    var d = bmp.LockBits(new Rectangle(0, 0, bmp.Width, bmp.Height), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
    var buf = new byte[d.Stride * bmp.Height]; Marshal.Copy(d.Scan0, buf, 0, buf.Length);
    int iw = bmp.Width, ih = bmp.Height, st = d.Stride; bmp.UnlockBits(d); bmp.Dispose();
    var o = new double[W * H]; var n = new int[W * H];
    for (int y = 0; y < ih; y++) for (int x = 0; x < iw; x++) {
      int i = y * st + x * 3;
      double l = (0.114 * buf[i] + 0.587 * buf[i + 1] + 0.299 * buf[i + 2]) / 255.0;
      int k = (y * H / ih) * W + (x * W / iw);
      o[k] += Math.Pow(l, 2.2); n[k]++;
    }
    for (int k = 0; k < o.Length; k++) if (n[k] > 0) o[k] /= n[k];
    return o;
  }

  // gaussian blur with sigma in km: wider in pixels toward the poles (longitude lines bunch up), wraps east-west
  public static double[] Blur(double[] src, double sigKm) {
    var tmp = new double[W * H]; var o = new double[W * H];
    for (int y = 0; y < H; y++) {
      double lat = (90 - (y + 0.5) * 180.0 / H) * Math.PI / 180, c = Math.Max(Math.Cos(lat), 0.02);
      double s = Math.Min(sigKm / (KM_PX * c), W / 4.0);
      if (s < 0.3) { Array.Copy(src, y * W, tmp, y * W, W); continue; }
      int r = (int)Math.Ceiling(s * 3); var k = new double[2 * r + 1]; double sum = 0;
      for (int j = -r; j <= r; j++) { k[j + r] = Math.Exp(-j * j / (2 * s * s)); sum += k[j + r]; }
      for (int j = 0; j < k.Length; j++) k[j] /= sum;
      for (int x = 0; x < W; x++) {
        double a = 0;
        for (int j = -r; j <= r; j++) { int xx = ((x + j) % W + W) % W; a += src[y * W + xx] * k[j + r]; }
        tmp[y * W + x] = a;
      }
    }
    double sv = sigKm / KM_PX;   // rows and columns are both 0.2 degree, so km per row = km per column at the equator
    int rv = (int)Math.Ceiling(sv * 3); var kv = new double[2 * rv + 1]; double sv2 = 0;
    for (int j = -rv; j <= rv; j++) { kv[j + rv] = Math.Exp(-j * j / (2 * sv * sv)); sv2 += kv[j + rv]; }
    for (int j = 0; j < kv.Length; j++) kv[j] /= sv2;
    for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
      double a = 0, wsum = 0;
      for (int j = -rv; j <= rv; j++) { int yy = y + j; if (yy < 0 || yy >= H) continue; a += tmp[yy * W + x] * kv[j + rv]; wsum += kv[j + rv]; }
      o[y * W + x] = a / wsum;
    }
    return o;
  }

  // colour ramp: stops are (value 0..1, r, g, b, alpha)
  public static void Save(string path, double[] t, double[,] stops) {
    var bmp = new Bitmap(W, H, PixelFormat.Format32bppArgb);
    var d = bmp.LockBits(new Rectangle(0, 0, W, H), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
    var buf = new byte[d.Stride * H];
    int ns = stops.GetLength(0);
    for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
      double v = Math.Max(0, Math.Min(1, t[y * W + x]));
      int s = 0; while (s < ns - 2 && v > stops[s + 1, 0]) s++;
      double f = (v - stops[s, 0]) / Math.Max(1e-9, stops[s + 1, 0] - stops[s, 0]); f = Math.Max(0, Math.Min(1, f));
      int i = y * d.Stride + x * 4;
      buf[i + 2] = (byte)(stops[s, 1] + (stops[s + 1, 1] - stops[s, 1]) * f);
      buf[i + 1] = (byte)(stops[s, 2] + (stops[s + 1, 2] - stops[s, 2]) * f);
      buf[i + 0] = (byte)(stops[s, 3] + (stops[s + 1, 3] - stops[s, 3]) * f);
      buf[i + 3] = (byte)(stops[s, 4] + (stops[s + 1, 4] - stops[s, 4]) * f);
    }
    Marshal.Copy(buf, 0, d.Scan0, buf.Length); bmp.UnlockBits(d);
    bmp.Save(path, ImageFormat.Png); bmp.Dispose();
  }
  public static double Pct(double[] a, double p) { var c = (double[])a.Clone(); Array.Sort(c); return c[(int)Math.Min(c.Length - 1, p * c.Length)]; }
}
'@

$ramp = { param($rows) $m = New-Object 'double[,]' $rows.Count, 5; for ($i = 0; $i -lt $rows.Count; $i++) { for ($j = 0; $j -lt 5; $j++) { $m[$i, $j] = $rows[$i][$j] } }; ,$m }

if ($Only -ne 'pop') {
  # ---- light pollution: sky glow = sum of blurs at growing distances (approximates the ~distance^-2.5 fall-off of sky glow)
  $sw = [Diagnostics.Stopwatch]::StartNew()
  $L = [Pre]::LoadLum("$Lib\night-lights.jpg")
  # the image paints unlit land dark blue (~3% brightness, the 90-99th percentile); subtract it so only real lights count
  $floor = [Pre]::Pct($L, 0.975)
  for ($k = 0; $k -lt $L.Length; $k++) { $L[$k] = [Math]::Max(0, $L[$k] - $floor) }
  $G = New-Object 'double[]' $L.Length
  # weights ~ sigma^-0.5: a sum of gaussians weighted this way falls off close to distance^-2.5 (Walker's law)
  foreach ($s in @(@(6, 1.0), @(18, 0.58), @(50, 0.35), @(140, 0.21))) {
    $b = [Pre]::Blur($L, $s[0]); $w = $s[1]
    for ($k = 0; $k -lt $G.Length; $k++) { $G[$k] += $b[$k] * $w }
  }
  $ref = [Pre]::Pct($G, 0.9995)
  # log scale: 4 decades below the brightest city cores = 0 (about 1% above a natural sky), brightest = 1
  $T = New-Object 'double[]' $G.Length
  for ($k = 0; $k -lt $G.Length; $k++) { $T[$k] = 1 + [Math]::Log10([Math]::Max($G[$k] / $ref, 1e-9)) / 4.0 }
  $stops = & $ramp @(
    @(0.00,  20,  30,  60,   0),    # natural sky: transparent
    @(0.08,  30,  50, 110,   0),
    @(0.22,  40,  70, 170, 120),    # slight glow: blue
    @(0.45,  40, 160, 120, 165),    # green
    @(0.60, 230, 220,  60, 190),    # yellow
    @(0.75, 245, 140,  40, 210),    # orange
    @(0.88, 230,  40,  40, 225),    # red
    @(1.00, 255, 235, 255, 240))    # white-pink city cores
  [Pre]::Save("$Lib\light-pollution.png", $T, $stops)
  "light pollution done in $([int]$sw.Elapsed.TotalSeconds) s"
}

if ($Only -ne 'light') {
  # ---- population: city populations spread over ~60 km and ~250 km (Natural Earth populated places)
  $txt = Get-Content "$Lib\cities.js" -Raw
  $P = New-Object 'double[]' ([Pre]::W * [Pre]::H)
  $n = 0
  foreach ($m in [regex]::Matches($txt, '\[\s*"(?:[^"\\]|\\.)*"\s*,\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,\s*[\d.]+\s*,\s*[\d.a-z]+\s*,\s*([\d.]+)\s*\]')) {
    $lon = [double]$m.Groups[1].Value; $lat = [double]$m.Groups[2].Value; $pop = [double]$m.Groups[3].Value
    $x = [int][Math]::Floor(($lon + 180) / 360 * [Pre]::W) % [Pre]::W; $y = [int][Math]::Min([Pre]::H - 1, [Math]::Floor((90 - $lat) / 180 * [Pre]::H))
    $P[$y * [Pre]::W + $x] += $pop; $n++
  }
  "cities read: $n"
  $a = [Pre]::Blur($P, 45); $b = [Pre]::Blur($P, 160)
  $D = New-Object 'double[]' $P.Length
  # the regional (160 km) term counts most: Natural Earth spaces its places evenly for labelling, so single small
  # towns must not light up on their own; dense clusters (Ganges plain, eastern China, Java, Nile) add up
  for ($k = 0; $k -lt $D.Length; $k++) { $D[$k] = 0.35 * $a[$k] + 1.0 * $b[$k] }
  $ref = [Pre]::Pct($D, 0.999)
  $T = New-Object 'double[]' $D.Length
  for ($k = 0; $k -lt $D.Length; $k++) { $T[$k] = 1 + [Math]::Log10([Math]::Max($D[$k] / $ref, 1e-9)) / 2.4 }
  $stops = & $ramp @(
    @(0.00,  80,  20, 120,   0),
    @(0.20,  90,  30, 140,   0),
    @(0.35, 110,  40, 170, 110),    # sparse: purple
    @(0.55, 200,  50, 140, 160),    # magenta
    @(0.75, 245, 120,  50, 200),    # orange
    @(1.00, 255, 235, 120, 235))    # dense: pale yellow
  [Pre]::Save("$Lib\population.png", $T, $stops)
  "population done"
}
