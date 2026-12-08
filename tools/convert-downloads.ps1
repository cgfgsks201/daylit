param([Parameter(Mandatory = $true)][string]$Src, [string]$Lib = "", [string]$Only = "")
# Turns downloaded source files into the small files Daylit ships in lib/. Run once after downloading; Daylit itself
# never fetches anything. -Src is a folder holding the downloads in these sub-folders:
#
#   marine\ne_10m_geography_marine_polys.geojson
#       https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_geography_marine_polys.geojson
#   volcano\volcanoes.json
#       https://webservices.volcano.si.edu/geoserver/GVP-VOTW/ows?service=WFS&version=2.0.0&request=GetFeature&typeName=GVP-VOTW:Smithsonian_VOTW_Holocene_Volcanoes&outputFormat=application/json
#   flights\routes.dat, flights\airports.dat
#       https://raw.githubusercontent.com/jpatokal/openflights/master/data/routes.dat  (and airports.dat)
#   co\co-YYYY-MM-01.png  (one per calendar month) and co\colormap.xml
#       https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=MOPITT_CO_Monthly_Total_Column_Day&CRS=EPSG:4326&BBOX=-90,-180,90,180&WIDTH=360&HEIGHT=180&FORMAT=image/png&TRANSPARENT=true&TIME=YYYY-MM-01
#       https://gibs.earthdata.nasa.gov/colormaps/v1.3/MOPITT_CO_Total_Column.xml
#   ships\shipdensity_commercial.zip  (458 MB; only converted with -Only ships)
#       https://datacatalogfiles.worldbank.org/ddh-published/0037580/5/DR0045405/shipdensity_commercial_.zip
#   power\gppd.zip  (4.2 MB)
#       https://wri-dataportal-prod.s3.amazonaws.com/manual/global_power_plant_database_v_1_3.zip
#   grid\grid.gpkg  (691 MB; only converted with -Only grid)
#       https://zenodo.org/api/records/3628142/files/grid.gpkg/content
#   empires\world_<year>.geojson  (one per year, e.g. world_1815, world_bc323)
#       https://raw.githubusercontent.com/aourednik/historical-basemaps/master/geojson/world_1815.geojson  (and so on)
#       Daylit's year picker lists the years in EMPIRE_YEARS in app.js; add a year there after converting it.
#   eclipse\SE<date><type>.html  (one per eclipse)
#       https://eclipse.gsfc.nasa.gov/SEpath/SEpath2001/SE2027Aug02Tpath.html  (and so on)
#
# Usage:  powershell -ExecutionPolicy Bypass -File tools\convert-downloads.ps1 -Src <folder> [-Only marine|volcano|routes|co|eclipse]
if (-not $Lib) { $Lib = Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) "..\lib" }
$Lib = (Resolve-Path $Lib).Path
$ErrorActionPreference = 'Stop'
$inv = [Globalization.CultureInfo]::InvariantCulture
function Write-Js($path, $varName, $header, $body) {
  [IO.File]::WriteAllText($path, "// $header`nwindow.$varName = $body;`n", (New-Object Text.UTF8Encoding $false))
  "{0}: {1:N0} bytes" -f (Split-Path $path -Leaf), (Get-Item $path).Length
}
function Get-JsStr($s) { if ($null -eq $s) { return 'null' }; '"' + ($s -replace '\\', '\\' -replace '"', '\"') + '"' }
function Get-Num($v, $digits) { if ($null -eq $v) { return 'null' }; [Math]::Round([double]$v, $digits).ToString($inv) }

Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.IO;
using System.IO.Compression;

// A small GeoTIFF reader: just enough to read one big single-band grid (classic or BigTIFF, strips or tiles,
// no compression / LZW / Deflate, with or without a predictor) and add its values up into a smaller lon/lat grid.
public static class Tiff {
  public static string Info = "";
  static BinaryReader br; static bool big;
  static long U(int size) { return size == 1 ? br.ReadByte() : size == 2 ? br.ReadUInt16() : size == 4 ? br.ReadUInt32() : (long)br.ReadUInt64(); }
  static int TypeSize(int t) { switch (t) { case 1: case 2: case 6: case 7: return 1; case 3: case 8: return 2; case 4: case 9: case 11: case 13: return 4; default: return 8; } }
  static double[] Vals(int type, long count, long valueOrOffset, long entryValuePos) {
    int ts = TypeSize(type); long save = br.BaseStream.Position;
    br.BaseStream.Position = ts * count <= (big ? 8 : 4) ? entryValuePos : valueOrOffset;
    var o = new double[count];
    for (long i = 0; i < count; i++) {
      switch (type) {
        case 3: o[i] = br.ReadUInt16(); break; case 8: o[i] = br.ReadInt16(); break;
        case 4: case 13: o[i] = br.ReadUInt32(); break; case 9: o[i] = br.ReadInt32(); break;
        case 11: o[i] = br.ReadSingle(); break; case 12: o[i] = br.ReadDouble(); break;
        case 16: case 18: o[i] = br.ReadUInt64(); break; case 17: o[i] = br.ReadInt64(); break;
        case 5: { double a = br.ReadUInt32(), b = br.ReadUInt32(); o[i] = a / b; break; }
        default: o[i] = br.ReadByte(); break;
      }
    }
    br.BaseStream.Position = save; return o;
  }
  static byte[] Lzw(byte[] src, int outLen) {
    var outp = new byte[outLen]; int op = 0;
    var dict = new byte[4096][]; for (int i = 0; i < 256; i++) dict[i] = new byte[] { (byte)i };
    int next = 258, width = 9; long bit = 0, total = (long)src.Length * 8; byte[] prev = null;
    while (bit + width <= total && op < outLen) {
      int code = 0;
      for (int k = 0; k < width; k++, bit++) code = (code << 1) | ((src[bit >> 3] >> (7 - (int)(bit & 7))) & 1);
      if (code == 257) break;
      if (code == 256) { next = 258; width = 9; prev = null; continue; }
      byte[] e;
      if (prev == null) e = dict[code];
      else {
        if (code < next && dict[code] != null) e = dict[code];
        else if (code == next) { e = new byte[prev.Length + 1]; Buffer.BlockCopy(prev, 0, e, 0, prev.Length); e[prev.Length] = prev[0]; }
        else break;
        if (next < 4096) { var n = new byte[prev.Length + 1]; Buffer.BlockCopy(prev, 0, n, 0, prev.Length); n[prev.Length] = e[0]; dict[next++] = n; }
      }
      if (e == null) break;
      int len = Math.Min(e.Length, outLen - op); Buffer.BlockCopy(e, 0, outp, op, len); op += len;
      prev = e;
      if (next >= (1 << width) - 1 && width < 12) width++;
    }
    return outp;
  }
  static byte[] Inflate(byte[] src, int outLen) {
    var outp = new byte[outLen];
    using (var ms = new MemoryStream(src, 2, src.Length - 2)) using (var ds = new DeflateStream(ms, CompressionMode.Decompress)) {
      int op = 0, n; while (op < outLen && (n = ds.Read(outp, op, outLen - op)) > 0) op += n;
    }
    return outp;
  }

  // adds every positive cell value into out (OW x OH, 90N..90S, 180W..180E)
  // tfw: optional world file values (from a .tfw beside the image), used when the TIFF has no GeoTIFF tags
  public static double[] Bin(string path, int OW, int OH, double[] tfw) {
    var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read, 1 << 20);
    br = new BinaryReader(fs);
    if (br.ReadUInt16() != 0x4949) throw new Exception("only little-endian TIFF supported");
    int ver = br.ReadUInt16(); big = ver == 43;
    long ifd; if (big) { br.ReadUInt16(); br.ReadUInt16(); ifd = (long)br.ReadUInt64(); } else ifd = br.ReadUInt32();
    br.BaseStream.Position = ifd;
    long n = big ? (long)br.ReadUInt64() : br.ReadUInt16();
    var tags = new System.Collections.Generic.Dictionary<int, double[]>(); string nodataTxt = null;
    for (long i = 0; i < n; i++) {
      long epos = br.BaseStream.Position;
      int tag = br.ReadUInt16(), type = br.ReadUInt16(); long count = big ? (long)br.ReadUInt64() : br.ReadUInt32();
      long valPos = br.BaseStream.Position; long vo = big ? (long)br.ReadUInt64() : br.ReadUInt32();
      if (tag == 42113) { var b = Vals(1, count, vo, valPos); var cs = new char[count]; for (int k = 0; k < count; k++) cs[k] = (char)b[k]; nodataTxt = new string(cs).Trim('\0', ' '); }
      else if (type != 2 && count < 50000000) tags[tag] = Vals(type, count, vo, valPos);
      br.BaseStream.Position = epos + (big ? 20 : 12);
    }
    Func<int, double, double> T = (t, d) => tags.ContainsKey(t) ? tags[t][0] : d;
    int W = (int)T(256, 0), H = (int)T(257, 0), bits = (int)T(258, 8), comp = (int)T(259, 1), pred = (int)T(317, 1), fmt = (int)T(339, 1), spp = (int)T(277, 1);
    if (spp != 1) throw new Exception("only single-band images supported");
    bool tiled = tags.ContainsKey(322);
    int bw = tiled ? (int)T(322, 0) : W, bh = tiled ? (int)T(323, 0) : (int)T(278, H);
    var offs = tiled ? tags[324] : tags[273]; var cnts = tiled ? tags[325] : tags[279];
    double sx, sy, tx, ty;
    if (tags.ContainsKey(33550) && tags.ContainsKey(33922)) { sx = tags[33550][0]; sy = tags[33550][1]; tx = tags[33922][3]; ty = tags[33922][4]; }
    else if (tfw != null) { sx = tfw[0]; sy = -tfw[3]; tx = tfw[4] - sx / 2; ty = tfw[5] + sy / 2; }
    else throw new Exception("no georeferencing: need GeoTIFF tags or a .tfw file");
    double nodata = double.NaN; if (nodataTxt != null) double.TryParse(nodataTxt, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out nodata);
    Info = string.Format("{0}x{1} bits {2} fmt {3} comp {4} pred {5} {6} {7}x{8}, origin {9},{10} step {11},{12} nodata {13}", W, H, bits, fmt, comp, pred, tiled ? "tiles" : "strips", bw, bh, tx, ty, sx, sy, nodataTxt);
    if (comp != 1 && comp != 5 && comp != 8 && comp != 32946) throw new Exception("unsupported compression " + comp + " (" + Info + ")");
    var oxOf = new int[W]; for (int x = 0; x < W; x++) { double lon = tx + (x + 0.5) * sx; oxOf[x] = (int)Math.Floor((lon + 180) / 360 * OW); oxOf[x] = ((oxOf[x] % OW) + OW) % OW; }
    var oyOf = new int[H]; for (int y = 0; y < H; y++) { double lat = ty - (y + 0.5) * sy; oyOf[y] = Math.Min(OH - 1, Math.Max(0, (int)Math.Floor((90 - lat) / 180 * OH))); }
    var outp = new double[OW * OH];
    int bps = bits / 8, across = tiled ? (W + bw - 1) / bw : 1;
    for (int blk = 0; blk < offs.Length; blk++) {
      int x0 = tiled ? (blk % across) * bw : 0, y0 = tiled ? (blk / across) * bh : blk * bh;
      int rows = tiled ? bh : Math.Min(bh, H - y0); if (rows <= 0 || cnts[blk] == 0) continue;
      br.BaseStream.Position = (long)offs[blk]; var raw = br.ReadBytes((int)cnts[blk]);
      int len = bw * rows * bps;
      byte[] d = comp == 1 ? raw : comp == 5 ? Lzw(raw, len) : Inflate(raw, len);
      if (pred == 2) {
        for (int r = 0; r < rows; r++) for (int c = 1; c < bw; c++) {
          int i = (r * bw + c) * bps, j = i - bps;
          if (bps == 1) d[i] += d[j];
          else if (bps == 2) BitConverter.GetBytes((ushort)(BitConverter.ToUInt16(d, i) + BitConverter.ToUInt16(d, j))).CopyTo(d, i);
          else if (bps == 4) BitConverter.GetBytes(BitConverter.ToUInt32(d, i) + BitConverter.ToUInt32(d, j)).CopyTo(d, i);
          else BitConverter.GetBytes(BitConverter.ToUInt64(d, i) + BitConverter.ToUInt64(d, j)).CopyTo(d, i);
        }
      } else if (pred == 3) {
        int rb = bw * bps; var tmp = new byte[rb];
        for (int r = 0; r < rows; r++) {
          int o = r * rb; for (int k = 1; k < rb; k++) d[o + k] += d[o + k - 1];
          Buffer.BlockCopy(d, o, tmp, 0, rb);
          for (int p = 0; p < bw; p++) for (int k = 0; k < bps; k++) d[o + p * bps + (bps - 1 - k)] = tmp[k * bw + p];
        }
      }
      for (int r = 0; r < rows; r++) {
        int y = y0 + r; if (y >= H) break; int rowOut = oyOf[y] * OW;
        for (int c = 0; c < bw; c++) {
          int x = x0 + c; if (x >= W) break;
          int i = (r * bw + c) * bps; double v;
          if (fmt == 3) v = bps == 4 ? BitConverter.ToSingle(d, i) : BitConverter.ToDouble(d, i);
          else if (fmt == 2) v = bps == 1 ? (sbyte)d[i] : bps == 2 ? BitConverter.ToInt16(d, i) : bps == 4 ? BitConverter.ToInt32(d, i) : BitConverter.ToInt64(d, i);
          else v = bps == 1 ? d[i] : bps == 2 ? BitConverter.ToUInt16(d, i) : bps == 4 ? BitConverter.ToUInt32(d, i) : (double)BitConverter.ToUInt64(d, i);
          if (!(v > 0) || v == nodata) continue;
          outp[rowOut + oxOf[x]] += v;
        }
      }
    }
    br.Close();
    return outp;
  }
}

// A minimal read-only SQLite reader, enough to walk one table of a GeoPackage (.gpkg) and hand over each row's
// geometry. GeoPackages are SQLite files; their geometries are "GP" blobs wrapping standard WKB.
public static class Gpkg {
  static FileStream fs; static int pageSize, usable;
  public static string Info = "";
  static byte[] Page(long n) { var b = new byte[pageSize]; fs.Position = (n - 1) * (long)pageSize; int o = 0, r; while (o < pageSize && (r = fs.Read(b, o, pageSize - o)) > 0) o += r; return b; }
  static long Varint(byte[] b, ref int p) {
    long v = 0;
    for (int i = 0; i < 8; i++) { byte c = b[p++]; v = (v << 7) + (c & 0x7f); if ((c & 0x80) == 0) return v; }
    return (v << 8) + b[p++];
  }
  static int U16(byte[] b, int p) { return (b[p] << 8) | b[p + 1]; }
  static long U32(byte[] b, int p) { return ((long)b[p] << 24) | ((long)b[p + 1] << 16) | ((long)b[p + 2] << 8) | b[p + 3]; }

  // the full payload of a table-leaf cell, following overflow pages
  static byte[] Payload(byte[] pg, int p, long size) {
    int X = usable - 35;
    if (size <= X) { var o = new byte[size]; Buffer.BlockCopy(pg, p, o, 0, (int)size); return o; }
    int M = ((usable - 12) * 32 / 255) - 23, K = (int)(M + ((size - M) % (usable - 4)));
    int local = K <= X ? K : M;
    var outp = new byte[size]; Buffer.BlockCopy(pg, p, outp, 0, local);
    long next = U32(pg, p + local); int got = local;
    while (got < size && next != 0) {
      var ov = Page(next); int n = (int)Math.Min(usable - 4, size - got);
      Buffer.BlockCopy(ov, 4, outp, got, n); got += n; next = U32(ov, 0);
    }
    return outp;
  }
  // decode a record into values: long, double, string, byte[] or null
  static object[] Record(byte[] r) {
    int p = 0; long hs = Varint(r, ref p); var types = new List<long>();
    while (p < hs) types.Add(Varint(r, ref p));
    var vals = new object[types.Count]; int q = (int)hs;
    for (int i = 0; i < types.Count; i++) {
      long t = types[i];
      if (t == 0) vals[i] = null;
      else if (t >= 1 && t <= 6) { int n = t <= 4 ? (int)t : t == 5 ? 6 : 8; long v = (sbyte)r[q]; for (int k = 1; k < n; k++) v = (v << 8) + r[q + k]; vals[i] = v; q += n; }
      else if (t == 7) { var d = new byte[8]; for (int k = 0; k < 8; k++) d[k] = r[q + 7 - k]; vals[i] = BitConverter.ToDouble(d, 0); q += 8; }
      else if (t == 8) vals[i] = 0L; else if (t == 9) vals[i] = 1L;
      else if (t >= 12 && t % 2 == 0) { int n = (int)((t - 12) / 2); var b = new byte[n]; Buffer.BlockCopy(r, q, b, 0, n); vals[i] = b; q += n; }
      else if (t >= 13) { int n = (int)((t - 13) / 2); vals[i] = System.Text.Encoding.UTF8.GetString(r, q, n); q += n; }
    }
    return vals;
  }
  // every row of the table whose b-tree starts at root
  static IEnumerable<object[]> Rows(long root) {
    var stack = new Stack<long>(); stack.Push(root);
    while (stack.Count > 0) {
      long pn = stack.Pop(); var pg = Page(pn); int h = pn == 1 ? 100 : 0; byte type = pg[h];
      int cells = U16(pg, h + 3);
      if (type == 0x05) {
        stack.Push(U32(pg, h + 8));
        for (int i = cells - 1; i >= 0; i--) stack.Push(U32(pg, U16(pg, h + 12 + 2 * i)));
      } else if (type == 0x0D) {
        for (int i = 0; i < cells; i++) {
          int p = U16(pg, h + 8 + 2 * i); long size = Varint(pg, ref p); Varint(pg, ref p);
          yield return Record(Payload(pg, p, size));
        }
      }
    }
  }
  public static long RootOf(string table) {
    foreach (var r in Rows(1)) if (r.Length >= 4 && (r[0] as string) == "table" && (r[1] as string) == table) return (long)r[3];
    return 0;
  }
  public static List<string[]> Tables() {
    var o = new List<string[]>();
    foreach (var r in Rows(1)) if ((r[0] as string) == "table") o.Add(new[] { r[1] as string, Convert.ToString(r[3]), r[4] as string });
    return o;
  }
  public static void Open(string path) {
    fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read, 1 << 16);
    var h = new byte[100]; fs.Read(h, 0, 100);
    pageSize = U16(h, 16); if (pageSize == 1) pageSize = 65536; usable = pageSize - h[20];
  }
  public static void Close() { fs.Close(); }

  // ---- WKB lines -> callback with flat lon,lat arrays
  static int wp; static byte[] wb; static bool le;
  static uint RU32() { uint v = le ? BitConverter.ToUInt32(wb, wp) : (uint)((wb[wp] << 24) | (wb[wp + 1] << 16) | (wb[wp + 2] << 8) | wb[wp + 3]); wp += 4; return v; }
  static double RD() { double v; if (le) v = BitConverter.ToDouble(wb, wp); else { var d = new byte[8]; for (int k = 0; k < 8; k++) d[k] = wb[wp + 7 - k]; v = BitConverter.ToDouble(d, 0); } wp += 8; return v; }
  static void Geom(List<double[]> outp) {
    le = wb[wp++] == 1; uint t = RU32();
    // geometry type: plain (2 = line), ISO (1002 = line with Z, 2002 with M, 3002 both) or EWKB flag bits
    uint iso = t & 0x0FFFFFFF, thou = iso / 1000, bt = iso % 1000;
    bool z = (t & 0x80000000) != 0 || thou == 1 || thou == 3, m = (t & 0x40000000) != 0 || thou == 2 || thou == 3;
    int dims = 2 + (z ? 1 : 0) + (m ? 1 : 0);
    if (bt == 2) { uint n = RU32(); var a = new double[n * 2]; for (int i = 0; i < n; i++) { a[2 * i] = RD(); a[2 * i + 1] = RD(); wp += 8 * (dims - 2); } outp.Add(a); }
    else if (bt == 5 || bt == 7) { uint n = RU32(); for (int i = 0; i < n; i++) Geom(outp); }
    else if (bt == 3) { uint nr = RU32(); for (int r = 0; r < nr; r++) { uint n = RU32(); var a = new double[n * 2]; for (int i = 0; i < n; i++) { a[2 * i] = RD(); a[2 * i + 1] = RD(); wp += 8 * (dims - 2); } outp.Add(a); } }
    else if (bt == 6) { uint n = RU32(); for (int i = 0; i < n; i++) Geom(outp); }
    else if (bt == 1) { var a = new double[] { RD(), RD() }; wp += 8 * (dims - 2); outp.Add(a); }
    else throw new Exception("WKB type " + t);
  }
  public static List<double[]> Lines(byte[] gp) {
    var outp = new List<double[]>();
    if (gp.Length < 8 || gp[0] != 0x47 || gp[1] != 0x50) return outp;
    int flags = gp[3], env = (flags >> 1) & 7, envBytes = env == 0 ? 0 : env == 1 ? 32 : env == 4 ? 64 : 48;
    wb = gp; wp = 8 + envBytes; Geom(outp);
    return outp;
  }

  // rasterise every line of a table onto W x H (lon/lat), counting how many lines cross each pixel
  public static double[] Rasterize(string table, int W, int H, out long rows, out long segs) {
    var acc = new double[W * H]; var stamp = new long[W * H]; rows = 0; segs = 0;
    long root = RootOf(table);
    foreach (var r in Rows(root)) {
      rows++;
      foreach (var v in r) {
        var gp = v as byte[]; if (gp == null || gp.Length < 8 || gp[0] != 0x47) continue;
        foreach (var a in Lines(gp)) {
          for (int i = 0; i + 3 < a.Length; i += 2) {
            double x0 = a[i], y0 = a[i + 1], x1 = a[i + 2], y1 = a[i + 3]; segs++;
            double len = Math.Max(Math.Abs(x1 - x0), Math.Abs(y1 - y0)); int n = Math.Max(1, (int)Math.Ceiling(len / (360.0 / W) * 2));
            for (int k = 0; k <= n; k++) {
              double f = (double)k / n, lon = x0 + (x1 - x0) * f, lat = y0 + (y1 - y0) * f;
              int px = ((int)Math.Floor((lon + 180) / 360 * W) % W + W) % W, py = Math.Min(H - 1, Math.Max(0, (int)Math.Floor((90 - lat) / 180 * H)));
              int idx = py * W + px; if (stamp[idx] == rows) continue; stamp[idx] = rows; acc[idx] += 1;
            }
          }
        }
      }
    }
    return acc;
  }
}

public static class Conv {
  // ---- a good label point inside a polygon: the inside point furthest from any edge (coarse grid, then finer)
  static bool Inside(List<double[]> rings, double x, double y) {
    bool c = false;
    foreach (var r in rings) for (int i = 0, j = r.Length / 2 - 1; i < r.Length / 2; j = i++) {
      double xi = r[2 * i], yi = r[2 * i + 1], xj = r[2 * j], yj = r[2 * j + 1];
      if ((yi > y) != (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
  }
  static double EdgeDist(List<double[]> rings, double x, double y) {
    double best = double.MaxValue, k = Math.Cos(y * Math.PI / 180);
    foreach (var r in rings) for (int i = 0, j = r.Length / 2 - 1; i < r.Length / 2; j = i++) {
      double ax = r[2 * j] * k, ay = r[2 * j + 1], bx = r[2 * i] * k, by = r[2 * i + 1], px = x * k, py = y;
      double dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l > 0 ? ((px - ax) * dx + (py - ay) * dy) / l : 0;
      t = Math.Max(0, Math.Min(1, t));
      double ex = ax + t * dx - px, ey = ay + t * dy - py, d = ex * ex + ey * ey;
      if (d < best) best = d;
    }
    return Math.Sqrt(best);
  }
  public static double[] LabelPoint(List<double[]> rings) {
    double x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    var o = rings[0];
    for (int i = 0; i < o.Length; i += 2) { x0 = Math.Min(x0, o[i]); x1 = Math.Max(x1, o[i]); y0 = Math.Min(y0, o[i + 1]); y1 = Math.Max(y1, o[i + 1]); }
    double bx = (x0 + x1) / 2, by = (y0 + y1) / 2, bd = -1, sx = (x1 - x0), sy = (y1 - y0);
    double cx = bx, cy = by;
    for (int pass = 0; pass < 3; pass++) {
      int n = 24;
      double ox = cx - sx / 2, oy = cy - sy / 2;
      for (int a = 0; a <= n; a++) for (int b = 0; b <= n; b++) {
        double x = ox + sx * a / n, y = oy + sy * b / n;
        if (!Inside(rings, x, y)) continue;
        double d = EdgeDist(rings, x, y);
        if (d > bd) { bd = d; bx = x; by = y; }
      }
      cx = bx; cy = by; sx /= 6; sy /= 6;
    }
    return new double[] { bx, by, Math.Max(bd, 0) };
  }

  // ---- PNG writer: t = 0..1 per pixel, ramp rows are (value, r, g, b, alpha)
  public static void SaveRamp(string path, double[] t, int W, int H, double[,] stops) {
    var bmp = new Bitmap(W, H, PixelFormat.Format32bppArgb);
    var d = bmp.LockBits(new Rectangle(0, 0, W, H), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
    var buf = new byte[d.Stride * H]; int ns = stops.GetLength(0);
    for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
      double v = t[y * W + x]; if (double.IsNaN(v)) continue;
      v = Math.Max(0, Math.Min(1, v));
      int s = 0; while (s < ns - 2 && v > stops[s + 1, 0]) s++;
      double f = Math.Max(0, Math.Min(1, (v - stops[s, 0]) / Math.Max(1e-9, stops[s + 1, 0] - stops[s, 0])));
      int i = y * d.Stride + x * 4;
      buf[i + 2] = (byte)(stops[s, 1] + (stops[s + 1, 1] - stops[s, 1]) * f);
      buf[i + 1] = (byte)(stops[s, 2] + (stops[s + 1, 2] - stops[s, 2]) * f);
      buf[i + 0] = (byte)(stops[s, 3] + (stops[s + 1, 3] - stops[s, 3]) * f);
      buf[i + 3] = (byte)(stops[s, 4] + (stops[s + 1, 4] - stops[s, 4]) * f);
    }
    Marshal.Copy(buf, 0, d.Scan0, buf.Length); bmp.UnlockBits(d); bmp.Save(path, ImageFormat.Png); bmp.Dispose();
  }

  // ---- air routes: each route adds its weight once to every pixel its great circle crosses
  public static double[] Routes(double[] lon1, double[] lat1, double[] lon2, double[] lat2, double[] w, int W, int H) {
    var acc = new double[W * H]; var stamp = new int[W * H];
    for (int r = 0; r < w.Length; r++) {
      double p1 = lat1[r] * Math.PI / 180, l1 = lon1[r] * Math.PI / 180, p2 = lat2[r] * Math.PI / 180, l2 = lon2[r] * Math.PI / 180;
      double ax = Math.Cos(p1) * Math.Cos(l1), ay = Math.Cos(p1) * Math.Sin(l1), az = Math.Sin(p1);
      double bx = Math.Cos(p2) * Math.Cos(l2), by = Math.Cos(p2) * Math.Sin(l2), bz = Math.Sin(p2);
      double dot = Math.Max(-1, Math.Min(1, ax * bx + ay * by + az * bz)), om = Math.Acos(dot);
      if (om < 1e-6) continue;
      int n = Math.Max(2, (int)Math.Ceiling(om * 180 / Math.PI / 0.03)); double so = Math.Sin(om);
      for (int k = 0; k <= n; k++) {
        double f = (double)k / n, A = Math.Sin((1 - f) * om) / so, B = Math.Sin(f * om) / so;
        double x = A * ax + B * bx, y = A * ay + B * by, z = A * az + B * bz;
        double lat = Math.Atan2(z, Math.Sqrt(x * x + y * y)) * 180 / Math.PI, lon = Math.Atan2(y, x) * 180 / Math.PI;
        int px = ((int)Math.Floor((lon + 180) / 360 * W) % W + W) % W, py = Math.Min(H - 1, Math.Max(0, (int)Math.Floor((90 - lat) / 180 * H)));
        int i = py * W + px; if (stamp[i] == r + 1) continue;
        stamp[i] = r + 1; acc[i] += w[r];
      }
    }
    return acc;
  }

  // ---- carbon monoxide: GIBS colours back to values (colour-map index 1..255), gaps filled from neighbours,
  //      then resampled (bilinear, wraps east-west) to W x H
  public static double[] ReadIndexed(string path, Dictionary<int, int> lut, out int iw, out int ih) {
    var bmp = new Bitmap(path); iw = bmp.Width; ih = bmp.Height;
    var d = bmp.LockBits(new Rectangle(0, 0, iw, ih), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
    var buf = new byte[d.Stride * ih]; Marshal.Copy(d.Scan0, buf, 0, buf.Length); int st = d.Stride; bmp.UnlockBits(d); bmp.Dispose();
    var o = new double[iw * ih];
    for (int y = 0; y < ih; y++) for (int x = 0; x < iw; x++) {
      int i = y * st + x * 4; o[y * iw + x] = double.NaN;
      if (buf[i + 3] < 128) continue;
      int key = (buf[i + 2] << 16) | (buf[i + 1] << 8) | buf[i];
      int idx; if (lut.TryGetValue(key, out idx)) o[y * iw + x] = idx;
    }
    return o;
  }
  public static void FillGaps(double[] v, int w, int h) {
    for (int pass = 0; pass < 400; pass++) {
      int left = 0; var nv = (double[])v.Clone();
      for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
        int i = y * w + x; if (!double.IsNaN(v[i])) continue;
        double s = 0; int n = 0;
        for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++) {
          int yy = y + dy; if (yy < 0 || yy >= h) continue;
          double q = v[yy * w + ((x + dx) % w + w) % w]; if (!double.IsNaN(q)) { s += q; n++; }
        }
        if (n > 0) nv[i] = s / n; else left++;
      }
      Array.Copy(nv, v, v.Length);
      if (left == 0) break;
    }
  }
  public static double[] Resample(double[] v, int w, int h, int W, int H) {
    var o = new double[W * H];
    for (int y = 0; y < H; y++) {
      double fy = Math.Max(0, Math.Min(h - 1.001, (y + 0.5) * h / H - 0.5)); int y0 = (int)fy; double ty = fy - y0;
      for (int x = 0; x < W; x++) {
        double fx = (x + 0.5) * w / W - 0.5; int x0 = (int)Math.Floor(fx); double tx = fx - x0;
        int xa = (x0 % w + w) % w, xb = (xa + 1) % w;
        double a = v[y0 * w + xa] * (1 - tx) + v[y0 * w + xb] * tx, b = v[(y0 + 1) * w + xa] * (1 - tx) + v[(y0 + 1) * w + xb] * tx;
        o[y * W + x] = a * (1 - ty) + b * ty;
      }
    }
    return o;
  }
  // ---- Douglas-Peucker line simplification of a closed ring (flat lon,lat pairs), tolerance in degrees
  public static double[] Simplify(double[] r, double tol) {
    int n = r.Length / 2; if (n <= 4) return r;
    var keep = new bool[n]; keep[0] = keep[n - 1] = true;
    var stack = new Stack<int[]>(); stack.Push(new[] { 0, n - 1 });
    while (stack.Count > 0) {
      var s = stack.Pop(); int a = s[0], b = s[1]; double best = -1; int bi = -1;
      double ax = r[2 * a], ay = r[2 * a + 1], dx = r[2 * b] - ax, dy = r[2 * b + 1] - ay, l = dx * dx + dy * dy;
      for (int i = a + 1; i < b; i++) {
        double px = r[2 * i] - ax, py = r[2 * i + 1] - ay, d;
        if (l == 0) d = px * px + py * py; else { double t = Math.Max(0, Math.Min(1, (px * dx + py * dy) / l)); double ex = px - t * dx, ey = py - t * dy; d = ex * ex + ey * ey; }
        if (d > best) { best = d; bi = i; }
      }
      if (bi > 0 && best > tol * tol) { keep[bi] = true; stack.Push(new[] { a, bi }); stack.Push(new[] { bi, b }); }
    }
    var o = new List<double>(); for (int i = 0; i < n; i++) if (keep[i]) { o.Add(r[2 * i]); o.Add(r[2 * i + 1]); }
    return o.ToArray();
  }
  // area in square degrees, shrunk by cos(latitude) so it is roughly proportional to real area
  public static double RingArea(double[] r) {
    double s = 0; int n = r.Length / 2;
    for (int i = 0, j = n - 1; i < n; j = i++) { double k = Math.Cos((r[2 * i + 1] + r[2 * j + 1]) / 2 * Math.PI / 180); s += (r[2 * j] - r[2 * i]) * k * (r[2 * j + 1] + r[2 * i + 1]) / 2; }
    return Math.Abs(s);
  }
  // compact text for a ring: whole numbers of 1/50 degree, first point absolute, then steps
  public static string Encode(double[] r) {
    var sb = new System.Text.StringBuilder(); int px = 0, py = 0;
    for (int i = 0; i < r.Length / 2; i++) {
      int x = (int)Math.Round(r[2 * i] * 50), y = (int)Math.Round(r[2 * i + 1] * 50);
      if (i > 0 && x == px && y == py) continue;
      if (sb.Length > 0) sb.Append(',');
      sb.Append(i == 0 ? x : x - px).Append(',').Append(i == 0 ? y : y - py); px = x; py = y;
    }
    return sb.ToString();
  }
  public static double Pct(double[] a, double p) {
    var l = new List<double>(); foreach (var x in a) if (x > 0) l.Add(x);
    if (l.Count == 0) return 1; l.Sort(); return l[(int)Math.Min(l.Count - 1, p * l.Count)];
  }
}
'@
$ramp = { param($rows) $m = New-Object 'double[,]' $rows.Count, 5; for ($i = 0; $i -lt $rows.Count; $i++) { for ($j = 0; $j -lt 5; $j++) { $m[$i, $j] = $rows[$i][$j] } }; ,$m }

# ---------------- sea, bay, gulf and strait names (Natural Earth, public domain)
if (-not $Only -or $Only -eq 'marine') {
  $fc = [IO.File]::ReadAllText("$Src\marine\ne_10m_geography_marine_polys.geojson", [Text.Encoding]::UTF8) | ConvertFrom-Json
  $rows = @()
  foreach ($f in $fc.features) {
    $p = $f.properties
    if ($p.featurecla -eq 'ocean' -and $p.name -ne 'Southern Ocean') { continue }   # the big oceans are drawn by app.js
    if (-not $p.name) { continue }
    # (assigned directly: an if-statement's output would unwrap a one-item array and lose a nesting level)
    $polys = $f.geometry.coordinates
    if ($f.geometry.type -eq 'Polygon') { $polys = @(, $polys) }
    # label the largest part
    $best = $null; $bestA = -1
    foreach ($poly in $polys) {
      $o = $poly[0]; $xs = $o | ForEach-Object { $_[0] }; $ys = $o | ForEach-Object { $_[1] }
      $a = (($xs | Measure-Object -Max -Min) | ForEach-Object { $_.Maximum - $_.Minimum }) * (($ys | Measure-Object -Max -Min) | ForEach-Object { $_.Maximum - $_.Minimum })
      if ($a -gt $bestA) { $bestA = $a; $best = $poly }
    }
    $rings = New-Object 'System.Collections.Generic.List[double[]]'
    foreach ($ring in $best) { $arr = New-Object 'double[]' ($ring.Count * 2); for ($i = 0; $i -lt $ring.Count; $i++) { $arr[2 * $i] = $ring[$i][0]; $arr[2 * $i + 1] = $ring[$i][1] }; $rings.Add($arr) }
    $lp = [Conv]::LabelPoint($rings)
    # [name, lon, lat, min zoom label level (Natural Earth min_label), class, room (degrees from the shore)]
    $rows += "[{0},{1},{2},{3},{4},{5}]" -f (Get-JsStr $p.name), (Get-Num $lp[0] 2), (Get-Num $lp[1] 2), (Get-Num $p.min_label 1), (Get-JsStr $p.featurecla), (Get-Num $lp[2] 2)
  }
  Write-Js "$Lib\marine-names.js" 'MARINE_DATA' 'Seas, gulfs, bays and straits: Natural Earth 1:10m "Marine Areas" (public domain). Made by tools/convert-downloads.ps1. [name, lon, lat, minLabel, class, room]' ("[`n" + ($rows -join ",`n") + "`n]")
}

# ---------------- volcanoes (Smithsonian Global Volcanism Program, Holocene list)
if (-not $Only -or $Only -eq 'volcano') {
  $fc = [IO.File]::ReadAllText("$Src\volcano\volcanoes.json", [Text.Encoding]::UTF8) | ConvertFrom-Json
  $rows = foreach ($f in $fc.features) {
    $p = $f.properties
    # [name, lon, lat, elevation m, last eruption year (null = unknown; negative = BCE), country]
    "[{0},{1},{2},{3},{4},{5}]" -f (Get-JsStr $p.Volcano_Name), (Get-Num $p.Longitude 3), (Get-Num $p.Latitude 3), (Get-Num $p.Elevation 0), (Get-Num $p.Last_Eruption_Year 0), (Get-JsStr $p.Country)
  }
  Write-Js "$Lib\volcanoes.js" 'VOLCANO_DATA' 'Volcanoes active in the last ~12,000 years: Smithsonian Institution Global Volcanism Program, Volcanoes of the World (VOTW) Holocene list. Made by tools/convert-downloads.ps1. [name, lon, lat, elevation m, last eruption year (null = unknown, negative = BCE), country]' ("[`n" + ($rows -join ",`n") + "`n]")
}

# ---------------- air routes (OpenFlights, ODbL; route data last updated June 2014)
if (-not $Only -or $Only -eq 'routes') {
  $ap = @{}
  foreach ($line in [IO.File]::ReadAllLines("$Src\flights\airports.dat", [Text.Encoding]::UTF8)) {
    $c = [regex]::Matches($line, '("([^"]*)"|[^,]*)(,|$)') | ForEach-Object { $_.Groups[1].Value.Trim('"') }
    if ($c.Count -ge 8) { $ap[$c[0]] = @([double]::Parse($c[7], $inv), [double]::Parse($c[6], $inv)) }
  }
  $pairs = @{}
  foreach ($line in [IO.File]::ReadAllLines("$Src\flights\routes.dat")) {
    $c = $line.Split(','); if ($c.Count -lt 6) { continue }
    $a = $c[3]; $b = $c[5]; if (-not $ap.ContainsKey($a) -or -not $ap.ContainsKey($b) -or $a -eq $b) { continue }
    $k = if ([string]::CompareOrdinal($a, $b) -lt 0) { "$a|$b" } else { "$b|$a" }
    $pairs[$k] = 1 + $(if ($pairs.ContainsKey($k)) { $pairs[$k] } else { 0 })
  }
  $n = $pairs.Count; "airports $($ap.Count), airport pairs $n"
  $lo1 = New-Object 'double[]' $n; $la1 = New-Object 'double[]' $n; $lo2 = New-Object 'double[]' $n; $la2 = New-Object 'double[]' $n; $w = New-Object 'double[]' $n
  $i = 0; foreach ($k in $pairs.Keys) { $ab = $k.Split('|'); $lo1[$i] = $ap[$ab[0]][0]; $la1[$i] = $ap[$ab[0]][1]; $lo2[$i] = $ap[$ab[1]][0]; $la2[$i] = $ap[$ab[1]][1]; $w[$i] = $pairs[$k]; $i++ }
  $RW = 3600; $RH = 1800   # (PowerShell names ignore case: don't reuse $w)
  $acc = [Conv]::Routes($lo1, $la1, $lo2, $la2, $w, $RW, $RH)
  $ref = [Conv]::Pct($acc, 0.995)
  $T = New-Object 'double[]' $acc.Length
  for ($k = 0; $k -lt $acc.Length; $k++) { $T[$k] = if ($acc[$k] -gt 0) { [Math]::Log10(1 + $acc[$k]) / [Math]::Log10(1 + $ref) } else { [double]::NaN } }
  $stops = & $ramp @(
    @(0.00,  90, 200, 255,  45),    # one airline: a faint thread
    @(0.35, 110, 215, 255,  95),
    @(0.70, 170, 235, 255, 170),
    @(1.00, 255, 255, 255, 235))    # trunk routes: white
  [Conv]::SaveRamp("$Lib\air-routes.png", $T, $RW, $RH, $stops)
  "air-routes.png: {0:N0} bytes" -f (Get-Item "$Lib\air-routes.png").Length
}

# ---------------- shipping lanes (World Bank / IMF Global Shipping Traffic Density, commercial ships, CC BY 4.0)
if ($Only -eq 'ships') {   # only when asked: the source is a 458 MB download
  $tif = Get-ChildItem "$Src\ships" -Recurse -Include *.tif, *.tiff | Sort-Object Length -Descending | Select-Object -First 1
  if (-not $tif) {   # unzip only the image and its world file (the zip also holds 3 GB of overviews we don't need)
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $z = [IO.Compression.ZipFile]::OpenRead((Get-ChildItem "$Src\ships\*.zip" | Select-Object -First 1).FullName)
    New-Item -ItemType Directory -Force "$Src\ships\unzipped" | Out-Null
    foreach ($e in $z.Entries) { if ($e.Name -match '\.(tif|tfw)$') { [IO.Compression.ZipFileExtensions]::ExtractToFile($e, "$Src\ships\unzipped\$($e.Name)", $true) } }
    $z.Dispose()
    $tif = Get-ChildItem "$Src\ships" -Recurse -Include *.tif, *.tiff | Sort-Object Length -Descending | Select-Object -First 1
  }
  "reading $($tif.Name) ($([Math]::Round($tif.Length / 1MB)) MB)"
  $tfwFile = [IO.Path]::ChangeExtension($tif.FullName, '.tfw')
  $tfw = if (Test-Path $tfwFile) { [double[]](Get-Content $tfwFile | Where-Object { $_.Trim() } | ForEach-Object { [double]::Parse($_.Trim(), $inv) }) } else { $null }
  $SW2 = 4800; $SH2 = 2400
  $sw = [Diagnostics.Stopwatch]::StartNew()
  $acc = [Tiff]::Bin($tif.FullName, $SW2, $SH2, $tfw)
  [Tiff]::Info; "read in $([int]$sw.Elapsed.TotalSeconds) s"
  $ref = [Conv]::Pct($acc, 0.998); $lo = [Conv]::Pct($acc, 0.72)
  "positions per cell: 72nd pct $lo, 99.8th pct $ref"
  # log scale from fairly busy water up to the busiest lanes; the scattered open-ocean traffic below that stays clear,
  # so the lanes themselves stand out
  $T = New-Object 'double[]' $acc.Length
  $span = [Math]::Log10($ref / $lo)
  for ($k = 0; $k -lt $acc.Length; $k++) { $T[$k] = if ($acc[$k] -gt $lo) { [Math]::Log10($acc[$k] / $lo) / $span } else { [double]::NaN } }
  $stops = & $ramp @(
    @(0.00,  30, 150, 140,   0),
    @(0.25,  40, 190, 160,  70),    # occasional traffic: faint teal
    @(0.55,  70, 225, 180, 150),
    @(0.80, 170, 250, 210, 210),
    @(1.00, 255, 255, 240, 240))    # main lanes and straits: near white
  [Conv]::SaveRamp("$Lib\shipping-lanes.png", $T, $SW2, $SH2, $stops)
  "shipping-lanes.png: {0:N0} bytes" -f (Get-Item "$Lib\shipping-lanes.png").Length
}

# ---------------- power plants (WRI Global Power Plant Database v1.3, CC BY 4.0)
if (-not $Only -or $Only -eq 'power') {
  $csv = Get-ChildItem "$Src\power" -Recurse -Filter global_power_plant_database.csv | Select-Object -First 1
  if (-not $csv -and (Test-Path "$Src\power\gppd.zip")) {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::ExtractToDirectory("$Src\power\gppd.zip", "$Src\power\x")
    $csv = Get-ChildItem "$Src\power" -Recurse -Filter global_power_plant_database.csv | Select-Object -First 1
  }
  # one letter per fuel; app.js has the matching colours
  $fuel = @{ Coal = 'C'; Gas = 'G'; Oil = 'O'; Petcoke = 'O'; Nuclear = 'N'; Hydro = 'H'; Wind = 'W'; Solar = 'S'; Geothermal = 'T'; Biomass = 'B'; Waste = 'B'; 'Wave and Tidal' = 'H'; Storage = 'X'; Cogeneration = 'X'; Other = 'X' }
  $rows = Import-Csv $csv.FullName | Sort-Object { [double]$_.capacity_mw } -Descending
  $out = foreach ($r in $rows) {
    $mw = [double]::Parse($r.capacity_mw, $inv); if ($mw -lt 1) { continue }
    $f = $fuel[$r.primary_fuel]; if (-not $f) { $f = 'X' }
    # names only for 100 MW and up (they're only shown zoomed in, and they're most of the file size)
    $nm = if ($mw -ge 100) { Get-JsStr $r.name } else { '0' }
    $yr = if ($r.commissioning_year) { [int][double]::Parse($r.commissioning_year, $inv) } else { 0 }
    "[{0},{1},{2},{3},`"{4}`",{5}]" -f (Get-Num ([double]::Parse($r.longitude, $inv)) 3), (Get-Num ([double]::Parse($r.latitude, $inv)) 3), [Math]::Round($mw), $nm, $f, $yr
  }
  Write-Js "$Lib\power-plants.js" 'POWER_DATA' 'Power plants of 1 MW and up: Global Power Plant Database v1.3 (World Resources Institute and partners, CC BY 4.0). Made by tools/convert-downloads.ps1. Biggest first. [lon, lat, MW, name (0 below 100 MW), fuel letter, year opened (0 = unknown)]' ("[`n" + ($out -join ",`n") + "`n]")
}

# ---------------- power grid lines (Gridfinder, Arderne et al. 2020, CC BY 4.0)
if ($Only -eq 'grid') {   # only when asked: the source is a 691 MB download
  [Gpkg]::Open("$Src\grid\grid.gpkg")
  $tables = [Gpkg]::Tables()
  foreach ($t in $tables) { "table {0} (root page {1}): {2}" -f $t[0], $t[1], ($t[2] -replace '\s+', ' ').Substring(0, [Math]::Min(160, ($t[2] -replace '\s+', ' ').Length)) }
  $feat = ($tables | Where-Object { $_[0] -notmatch '^(gpkg_|rtree_|sqlite_)' } | Select-Object -First 1)[0]
  "feature table: $feat"
  $GW = 4800; $GH = 2400; $rows = 0; $segs = 0; $sw = [Diagnostics.Stopwatch]::StartNew()
  $acc = [Gpkg]::Rasterize($feat, $GW, $GH, [ref]$rows, [ref]$segs)
  [Gpkg]::Close()
  "rows $rows, segments $segs, in $([int]$sw.Elapsed.TotalSeconds) s"
  $ref = [Conv]::Pct($acc, 0.995)
  $T = New-Object 'double[]' $acc.Length
  for ($k = 0; $k -lt $acc.Length; $k++) { $T[$k] = if ($acc[$k] -gt 0) { [Math]::Min(1, [Math]::Log(1 + $acc[$k]) / [Math]::Log(1 + $ref)) } else { [double]::NaN } }
  $stops = & $ramp @(
    @(0.00, 255, 190,  70, 120),    # a single line: amber
    @(0.50, 255, 215, 110, 190),
    @(1.00, 255, 245, 200, 240))    # dense networks: pale yellow
  [Conv]::SaveRamp("$Lib\power-grid.png", $T, $GW, $GH, $stops)
  "power-grid.png: {0:N0} bytes" -f (Get-Item "$Lib\power-grid.png").Length
}

# ---------------- historical borders and empires (historical-basemaps by André Ourednik, GPL-3.0)
if (-not $Only -or $Only -eq 'empires') {
  New-Item -ItemType Directory -Force "$Lib\empires" | Out-Null
  $years = @()
  foreach ($f in Get-ChildItem "$Src\empires\world_*.geojson") {
    $y = $f.BaseName -replace '^world_', ''
    $fc = [IO.File]::ReadAllText($f.FullName, [Text.Encoding]::UTF8) | ConvertFrom-Json
    $feats = foreach ($ft in $fc.features) {
      $p = $ft.properties; if (-not $ft.geometry) { continue }
      $polys = $ft.geometry.coordinates
      if ($ft.geometry.type -eq 'Polygon') { $polys = @(, $polys) }
      $rings = @(); $area = 0; $bestA = -1; $bestPoly = $null
      foreach ($poly in $polys) {
        $pr = New-Object 'System.Collections.Generic.List[double[]]'
        foreach ($ring in $poly) {
          $arr = New-Object 'double[]' ($ring.Count * 2)
          for ($i = 0; $i -lt $ring.Count; $i++) { $arr[2 * $i] = $ring[$i][0]; $arr[2 * $i + 1] = $ring[$i][1] }
          $s = [Conv]::Simplify($arr, 0.03)
          if ($s.Length -ge 8) { $pr.Add($s); $rings += [Conv]::Encode($s) }
        }
        if ($pr.Count -gt 0) { $a = [Conv]::RingArea($pr[0]); $area += $a; if ($a -gt $bestA) { $bestA = $a; $bestPoly = $pr } }
      }
      if (-not $rings.Count) { continue }
      $lp = [Conv]::LabelPoint($bestPoly)
      $name = if ($p.NAME) { $p.NAME } else { $p.ABBREVN }
      $subj = if ($p.SUBJECTO) { $p.SUBJECTO } else { $name }
      # [name, ruling power, border precision 1-3, label lon, lat, area (sq. degrees), rings...]
      "[{0},{1},{2},{3},{4},{5},[{6}]]" -f (Get-JsStr $name), (Get-JsStr $subj), $(if ($p.BORDERPRECISION) { [int]$p.BORDERPRECISION } else { 1 }),
        (Get-Num $lp[0] 2), (Get-Num $lp[1] 2), (Get-Num $area 1), (($rings | ForEach-Object { "[$_]" }) -join ',')
    }
    $out = "$Lib\empires\$y.js"
    [IO.File]::WriteAllText($out, "// Borders in $y`: historical-basemaps by Andr$([char]0xE9) Ourednik (github.com/aourednik/historical-basemaps), GPL-3.0. Simplified by tools/convert-downloads.ps1.`n// [name, ruling power, border precision (1 approximate .. 3 legal), label lon, label lat, area, rings: x,y in 1/50 degree, first point then steps]`n(window.EMPIRES = window.EMPIRES || {})['$y'] = [`n" + ($feats -join ",`n") + "`n];`n", (New-Object Text.UTF8Encoding $false))
    "{0}: {1} regions, {2:N0} bytes" -f $y, @($feats).Count, (Get-Item $out).Length
  }
}

# ---------------- carbon monoxide by calendar month (NASA MOPITT via GIBS)
if (-not $Only -or $Only -eq 'co') {
  $x = [xml](Get-Content "$Src\co\colormap.xml" -Raw)
  $lut = New-Object 'System.Collections.Generic.Dictionary[int,int]'
  foreach ($e in $x.SelectNodes('//*[local-name()="ColorMapEntry"]')) {
    if ($e.nodata -eq 'true') { continue }
    $c = $e.rgb.Split(',') | ForEach-Object { [int]$_ }; $key = ($c[0] -shl 16) -bor ($c[1] -shl 8) -bor $c[2]
    if (-not $lut.ContainsKey($key)) { $lut[$key] = [int]$e.ref }
  }
  New-Item -ItemType Directory -Force "$Lib\co" | Out-Null
  $stops = & $ramp @(
    @(0.00, 120,  90,  60,   0),    # background CO: clear
    @(0.25, 200, 160,  90,  70),    # a little raised: tan haze
    @(0.50, 235, 130,  40, 140),    # orange
    @(0.75, 200,  50,  40, 190),    # red: heavy fire smoke / industry
    @(1.00, 110,  20,  80, 225))    # deep purple: the worst
  foreach ($f in Get-ChildItem "$Src\co\co-*.png") {
    $mo = [int]($f.BaseName -replace '^co-\d{4}-(\d\d)-\d\d$', '$1')
    $iw = 0; $ih = 0
    $v = [Conv]::ReadIndexed($f.FullName, $lut, [ref]$iw, [ref]$ih)
    [Conv]::FillGaps($v, $iw, $ih)
    $r = [Conv]::Resample($v, $iw, $ih, 720, 360)
    # colour-map index 1..255 runs linearly over 1.0e18 .. 4.0e18 molecules/cm2; clean air ~1.6e18, heavy smoke 3.4e18+
    $T = New-Object 'double[]' $r.Length
    for ($k = 0; $k -lt $r.Length; $k++) {
      $val = 1.0 + 3.0 * ($r[$k] - 1) / 254; $T[$k] = ($val - 1.75) / (3.4 - 1.75)
      # the satellite sees little near the poles (filled in from neighbours above), so fade out past 65 degrees
      $lat = [Math]::Abs(90 - ([Math]::Floor($k / 720) + 0.5) / 2)
      if ($lat -gt 65) { $T[$k] *= [Math]::Max(0, (78 - $lat) / 13) }
    }
    $out = "$Lib\co\{0:D2}.png" -f $mo
    [Conv]::SaveRamp($out, $T, 720, 360, $stops)
    "{0} <- {1}: {2:N0} bytes" -f (Split-Path $out -Leaf), $f.Name, (Get-Item $out).Length
  }
}

# ---------------- solar eclipse paths (NASA GSFC, Fred Espenak)
if (-not $Only -or $Only -eq 'eclipse') {
  function Get-Coord($s) {
    $m = [regex]::Match($s, '(\d+)\s+(\d+\.\d)([NS])\s+(\d+)\s+(\d+\.\d)([EW])')
    if (-not $m.Success) { return $null }
    $lat = [int]$m.Groups[1].Value + [double]::Parse($m.Groups[2].Value, $inv) / 60; if ($m.Groups[3].Value -eq 'S') { $lat = -$lat }
    $lon = [int]$m.Groups[4].Value + [double]::Parse($m.Groups[5].Value, $inv) / 60; if ($m.Groups[6].Value -eq 'W') { $lon = -$lon }
    "[{0},{1}]" -f (Get-Num $lon 3), (Get-Num $lat 3)
  }
  $types = @{ T = 'total'; A = 'annular'; H = 'hybrid' }
  $out = foreach ($f in Get-ChildItem "$Src\eclipse\SE*.html" | Sort-Object Name) {
    $m = [regex]::Match($f.BaseName, '^SE(\d{4})(\w{3})(\d\d)([TAH])$')
    $date = [datetime]::ParseExact("$($m.Groups[1].Value) $($m.Groups[2].Value) $($m.Groups[3].Value)", 'yyyy MMM dd', $inv)
    $text = ([IO.File]::ReadAllText($f.FullName)) -replace '<[^>]+>', '' -replace '&#176;|&#180;', ' '
    $N = @(); $S = @(); $C = @(); $best = $null; $bestDur = -1
    foreach ($line in $text -split "`n") {
      if ($line -notmatch '^\s*(\d\d:\d\d|Limits)\s') { continue }
      if ($line.Length -lt 67) { continue }
      $pn = Get-Coord $line.Substring(9, 18); $ps = Get-Coord $line.Substring(29, 18); $pc = Get-Coord $line.Substring(49, 18)
      if ($pn) { $N += $pn }; if ($ps) { $S += $ps }
      if ($pc) {
        $C += $pc
        $dm = [regex]::Match($line.Substring(67), '(\d+)\s+(\d+)m(\d+\.\d)s\s*$')
        if ($dm.Success) { $dur = [int]$dm.Groups[2].Value * 60 + [double]::Parse($dm.Groups[3].Value, $inv); if ($dur -gt $bestDur) { $bestDur = $dur; $best = @($pc, [int]$dm.Groups[1].Value) } }
      }
    }
    "{{ date: '{0}', type: '{1}', maxDur: {2}, width: {3}, at: {4},`n    c: [{5}],`n    n: [{6}],`n    s: [{7}] }}" -f $date.ToString('yyyy-MM-dd'), $types[$m.Groups[4].Value], [Math]::Round($bestDur), $best[1], $best[0], ($C -join ','), ($N -join ','), ($S -join ',')
    "  {0}: {1} central points" -f $f.BaseName, $C.Count | Write-Host
  }
  Write-Js "$Lib\eclipses.js" 'ECLIPSE_DATA' 'Paths of total, annular and hybrid solar eclipses: "Eclipse Predictions by Fred Espenak, NASA GSFC" (eclipse.gsfc.nasa.gov). Made by tools/convert-downloads.ps1. c = central line, n / s = northern / southern limits ([lon, lat], every 2 min), maxDur = longest duration in seconds, width = path width in km there, at = that point' ("[`n  " + ($out -join ",`n  ") + "`n]")
}
