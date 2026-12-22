using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

namespace FolioDesktop
{
    internal sealed class BrowserMatch
    {
        public string Name;
        public string Path;
    }

    internal static class Program
    {
        private static readonly Dictionary<string, byte[]> Assets = new Dictionary<string, byte[]>(StringComparer.OrdinalIgnoreCase);
        private const int WM_SETICON = 0x0080;
        private static readonly IntPtr ICON_SMALL = new IntPtr(0);
        private static readonly IntPtr ICON_BIG = new IntPtr(1);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern uint PrivateExtractIcons(
            string lpszFile,
            int nIconIndex,
            int cxIcon,
            int cyIcon,
            out IntPtr phicon,
            out uint piconid,
            uint nIcons,
            uint flags
        );

        [DllImport("user32.dll", CharSet = CharSet.Auto)]
        private static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern bool DestroyIcon(IntPtr hIcon);

        [DllImport("user32.dll")]
        private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

        private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

        [DllImport("user32.dll")]
        private static extern bool IsWindowVisible(IntPtr hWnd);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

        [DllImport("user32.dll")]
        private static extern IntPtr GetForegroundWindow();

        [DllImport("user32.dll")]
        private static extern bool IsIconic(IntPtr hWnd);

        [DllImport("kernel32.dll")]
        private static extern IntPtr GetCurrentProcess();

        [DllImport("kernel32.dll")]
        private static extern uint GetCurrentProcessId();

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern IntPtr OpenProcess(uint dwDesiredAccess, bool bInheritHandle, uint dwProcessId);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool CloseHandle(IntPtr hObject);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool SetProcessWorkingSetSizeEx(
            IntPtr hProcess,
            IntPtr dwMinimumWorkingSetSize,
            IntPtr dwMaximumWorkingSetSize,
            uint Flags
        );

        [DllImport("psapi.dll", SetLastError = true)]
        private static extern bool EmptyWorkingSet(IntPtr hProcess);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern IntPtr CreateToolhelp32Snapshot(uint dwFlags, uint th32ProcessID);

        [DllImport("kernel32.dll", EntryPoint = "Process32FirstW", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool Process32FirstW(IntPtr hSnapshot, ref PROCESSENTRY32 lppe);

        [DllImport("kernel32.dll", EntryPoint = "Process32NextW", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool Process32NextW(IntPtr hSnapshot, ref PROCESSENTRY32 lppe);

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct PROCESSENTRY32
        {
            public uint dwSize;
            public uint cntUsage;
            public uint th32ProcessID;
            public UIntPtr th32DefaultHeapID;
            public uint th32ModuleID;
            public uint cntThreads;
            public uint th32ParentProcessID;
            public int pcPriClassBase;
            public uint dwFlags;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)]
            public string szExeFile;
        }

        private const uint TH32CS_SNAPPROCESS = 0x00000002u;
        private const uint PROCESS_QUERY_INFORMATION = 0x0400u;
        private const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000u;
        private const uint PROCESS_SET_QUOTA = 0x0100u;
        private const uint PROCESS_VM_READ = 0x0010u;
        private const uint QUOTA_LIMITS_HARDWS_MAX_DISABLE = 0x00000008u;
        private const uint QUOTA_LIMITS_HARDWS_MIN_DISABLE = 0x00000002u;
        private static volatile bool _memoryMonitorStop;

        private static void ApplyExeIconToWindow(IntPtr hwnd)
        {
            if (hwnd == IntPtr.Zero) return;
            try
            {
                uint iconId;
                IntPtr hBig = IntPtr.Zero;
                IntPtr hSmall = IntPtr.Zero;
                if (PrivateExtractIcons(Application.ExecutablePath, 0, 256, 256, out hBig, out iconId, 1, 0) > 0 && hBig != IntPtr.Zero)
                {
                    SendMessage(hwnd, WM_SETICON, ICON_BIG, hBig);
                }
                if (PrivateExtractIcons(Application.ExecutablePath, 0, 32, 32, out hSmall, out iconId, 1, 0) > 0 && hSmall != IntPtr.Zero)
                {
                    SendMessage(hwnd, WM_SETICON, ICON_SMALL, hSmall);
                }
            }
            catch { }
        }

        private static void ApplyIconToBrowserWindow(Process browserProc)
        {
            try
            {
                int targetPid = browserProc.Id;
                for (int attempt = 0; attempt < 30; attempt++)
                {
                    if (browserProc.HasExited) return;
                    bool applied = false;
                    EnumWindows(delegate(IntPtr hwnd, IntPtr lParam)
                    {
                        if (!IsWindowVisible(hwnd)) return true;
                        uint pid;
                        GetWindowThreadProcessId(hwnd, out pid);
                        StringBuilder cls = new StringBuilder(64);
                        GetClassName(hwnd, cls, cls.Capacity);
                        if (!string.Equals(cls.ToString(), "Chrome_WidgetWin_1", StringComparison.Ordinal)) return true;
                        StringBuilder title = new StringBuilder(256);
                        GetWindowText(hwnd, title, title.Capacity);
                        string t = title.ToString();
                        if ((int)pid == targetPid || t.StartsWith("Folio", StringComparison.Ordinal))
                        {
                            ApplyExeIconToWindow(hwnd);
                            applied = true;
                        }
                        return true;
                    }, IntPtr.Zero);
                    if (applied && attempt >= 10) return;
                    Thread.Sleep(200);
                }
            }
            catch { }
        }

        private static void TrimProcessHandle(IntPtr hProcess, bool clampSoftOneMb)
        {
            if (hProcess == IntPtr.Zero) return;
            try
            {
                if (clampSoftOneMb)
                {
                    SetProcessWorkingSetSizeEx(
                        hProcess,
                        new IntPtr(262144),
                        new IntPtr(1048576),
                        QUOTA_LIMITS_HARDWS_MIN_DISABLE | QUOTA_LIMITS_HARDWS_MAX_DISABLE
                    );
                }
                EmptyWorkingSet(hProcess);
                SetProcessWorkingSetSizeEx(hProcess, new IntPtr(-1), new IntPtr(-1), 0);
            }
            catch { }
        }

        internal static void TrimSelfMemory()
        {
            try
            {
                GC.Collect(2, GCCollectionMode.Forced);
                GC.WaitForPendingFinalizers();
                GC.Collect(2, GCCollectionMode.Forced);
                TrimProcessHandle(GetCurrentProcess(), true);
            }
            catch { }
        }

        private static HashSet<int> CollectProcessTreePids(int rootPid)
        {
            HashSet<int> result = new HashSet<int>();
            result.Add(rootPid);
            Dictionary<int, List<int>> children = new Dictionary<int, List<int>>();
            IntPtr snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0u);
            if (snap == IntPtr.Zero || snap == new IntPtr(-1))
            {
                return result;
            }
            try
            {
                PROCESSENTRY32 pe = new PROCESSENTRY32();
                pe.dwSize = (uint)Marshal.SizeOf(typeof(PROCESSENTRY32));
                if (Process32FirstW(snap, ref pe))
                {
                    do
                    {
                        int pid = (int)pe.th32ProcessID;
                        int ppid = (int)pe.th32ParentProcessID;
                        List<int> list;
                        if (!children.TryGetValue(ppid, out list))
                        {
                            list = new List<int>(4);
                            children[ppid] = list;
                        }
                        list.Add(pid);
                    }
                    while (Process32NextW(snap, ref pe));
                }
            }
            catch { }
            finally
            {
                CloseHandle(snap);
            }

            Queue<int> queue = new Queue<int>();
            queue.Enqueue(rootPid);
            while (queue.Count > 0)
            {
                int current = queue.Dequeue();
                List<int> kids;
                if (!children.TryGetValue(current, out kids)) continue;
                for (int i = 0; i < kids.Count; i++)
                {
                    int kid = kids[i];
                    if (result.Add(kid))
                    {
                        queue.Enqueue(kid);
                    }
                }
            }
            return result;
        }

        private static bool IsFolioFocused(HashSet<int> treePids, uint selfPid)
        {
            IntPtr fg = GetForegroundWindow();
            if (fg == IntPtr.Zero || IsIconic(fg)) return false;
            uint fgPid;
            GetWindowThreadProcessId(fg, out fgPid);
            if (fgPid == 0) return false;
            return fgPid == selfPid || treePids.Contains((int)fgPid);
        }

        private static void TrimProcessTree(HashSet<int> treePids)
        {
            TrimSelfMemory();
            foreach (int pid in treePids)
            {
                IntPtr hProc = OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_SET_QUOTA | PROCESS_VM_READ, false, (uint)pid);
                if (hProc == IntPtr.Zero)
                {
                    hProc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SET_QUOTA, false, (uint)pid);
                }
                if (hProc != IntPtr.Zero)
                {
                    try
                    {
                        TrimProcessHandle(hProc, true);
                    }
                    finally
                    {
                        CloseHandle(hProc);
                    }
                }
            }
        }

        private static void MemoryWatchLoop(Process browserProc)
        {
            try
            {
                uint selfPid = GetCurrentProcessId();
                int rootPid = browserProc.Id;
                int unfocusedMs = 0;
                int sinceLastTrimMs = 0;
                int refreshTreeMs = 0;
                HashSet<int> treePids = CollectProcessTreePids(rootPid);

                while (!_memoryMonitorStop && _running && !browserProc.HasExited)
                {
                    Thread.Sleep(500);
                    if (_memoryMonitorStop || !_running || browserProc.HasExited) break;

                    refreshTreeMs += 500;
                    if (refreshTreeMs >= 3000)
                    {
                        treePids = CollectProcessTreePids(rootPid);
                        refreshTreeMs = 0;
                    }

                    if (IsFolioFocused(treePids, selfPid))
                    {
                        unfocusedMs = 0;
                        sinceLastTrimMs = 0;
                    }
                    else
                    {
                        unfocusedMs += 500;
                        if (unfocusedMs == 1500)
                        {
                            treePids = CollectProcessTreePids(rootPid);
                            TrimProcessTree(treePids);
                            sinceLastTrimMs = 0;
                        }
                        else if (unfocusedMs > 1500)
                        {
                            sinceLastTrimMs += 500;
                            if (sinceLastTrimMs >= 5000)
                            {
                                treePids = CollectProcessTreePids(rootPid);
                                TrimProcessTree(treePids);
                                sinceLastTrimMs = 0;
                            }
                        }
                    }
                }
            }
            catch { }
        }
        private static readonly string SessionToken = Guid.NewGuid().ToString("N");
        private static TcpListener _listener;
        private static volatile bool _running;
        private static int _port;
        private static string _appUrl;
        private static string _tempProfileDir;
        private static readonly HashSet<string> AllowedImageExts = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            ".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".svg"
        };

        [STAThread]
        private static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            try
            {
                LoadEmbeddedAssets();
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "Failed to load embedded Folio resources:\r\n" + ex.Message,
                    "Folio",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                return;
            }

            try
            {
                _listener = new TcpListener(IPAddress.Loopback, 0);
                _listener.Start();
                _port = ((IPEndPoint)_listener.LocalEndpoint).Port;
                _appUrl = "http://127.0.0.1:" + _port + "/#app";
                _running = true;

                Thread serverThread = new Thread(ServerLoop);
                serverThread.IsBackground = true;
                serverThread.Start();
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "Failed to start local Folio server:\r\n" + ex.Message,
                    "Folio",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                return;
            }

            BrowserMatch browser = FindChromiumBrowser();
            bool needControlWindow = true;

            if (browser != null)
            {
                try
                {
                    _tempProfileDir = Path.Combine(Path.GetTempPath(), "folio-ui-" + Guid.NewGuid().ToString("N"));
                    Directory.CreateDirectory(_tempProfileDir);

                    ProcessStartInfo psi = new ProcessStartInfo();
                    psi.FileName = browser.Path;
                    psi.Arguments = string.Format(
                        "--app={0} --user-data-dir=\"{1}\" --no-first-run --no-default-browser-check --window-size=1280,860 " +
                        "--disable-gpu --enable-low-end-device-mode --renderer-process-limit=1 --process-per-site " +
                        "--aggressive-cache-discard --disk-cache-size=1 --media-cache-size=1 " +
                        "--disable-extensions --disable-plugins --disable-background-networking --disable-sync " +
                        "--disable-component-update --disable-default-apps --no-report-upload --no-pings " +
                        "--disable-breakpad --disable-crash-reporter --disable-domain-reliability --disable-speech-api " +
                        "--js-flags=\"--optimize-for-size --max-old-space-size=128\" " +
                        "--disable-features=TranslateUI,OptimizationHints,MediaRouter,DialMediaRouteProvider,SpareRendererForSitePerProcess,BackForwardCache,Prerender2,InterestFeedContentSuggestions,msEdgeSidebarV2,msHubSearch,msEdgeShoppingAssist,msCollections,msEdgeWorkspaces,msImplicitSignin,msEdgeMiniMenu",
                        _appUrl,
                        _tempProfileDir);
                    psi.UseShellExecute = false;

                    DateTime started = DateTime.UtcNow;
                    Process proc = Process.Start(psi);
                    if (proc != null)
                    {
                        _memoryMonitorStop = false;
                        Thread iconThread = new Thread(delegate()
                        {
                            ApplyIconToBrowserWindow(proc);
                        });
                        iconThread.IsBackground = true;
                        iconThread.Start();

                        Thread memoryThread = new Thread(delegate()
                        {
                            MemoryWatchLoop(proc);
                        });
                        memoryThread.IsBackground = true;
                        memoryThread.Start();

                        proc.WaitForExit();
                        _memoryMonitorStop = true;
                        TimeSpan elapsed = DateTime.UtcNow - started;
                        if (elapsed.TotalMilliseconds >= 2500)
                        {
                            needControlWindow = false;
                        }
                    }
                }
                catch
                {
                    needControlWindow = true;
                }
            }

            if (needControlWindow)
            {
                OpenDefaultBrowser(_appUrl);
                Application.Run(new HostForm(browser != null ? browser.Name : "Default browser", _appUrl));
            }

            Shutdown();
        }

        private static void Shutdown()
        {
            _running = false;
            try
            {
                if (_listener != null)
                {
                    _listener.Stop();
                }
            }
            catch { }

            if (!string.IsNullOrEmpty(_tempProfileDir))
            {
                for (int attempt = 0; attempt < 5; attempt++)
                {
                    try
                    {
                        if (Directory.Exists(_tempProfileDir))
                        {
                            Directory.Delete(_tempProfileDir, true);
                        }
                        break;
                    }
                    catch
                    {
                        Thread.Sleep(200);
                    }
                }
            }
        }

        private static void OpenDefaultBrowser(string url)
        {
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = url;
                psi.UseShellExecute = true;
                Process.Start(psi);
            }
            catch { }
        }

        private static void LoadEmbeddedAssets()
        {
            Assembly asm = Assembly.GetExecutingAssembly();
            Stream resStream = asm.GetManifestResourceStream("Folio.app.zip");
            if (resStream == null)
            {
                throw new InvalidOperationException("Embedded resource Folio.app.zip not found.");
            }
            using (resStream)
            using (ZipArchive archive = new ZipArchive(resStream, ZipArchiveMode.Read))
            {
                foreach (ZipArchiveEntry entry in archive.Entries)
                {
                    if (string.IsNullOrEmpty(entry.Name))
                    {
                        continue;
                    }
                    string key = entry.FullName.Replace('\\', '/').TrimStart('/');
                    using (Stream es = entry.Open())
                    using (MemoryStream ms = new MemoryStream())
                    {
                        es.CopyTo(ms);
                        Assets[key] = ms.ToArray();
                    }
                }
            }
        }

        private static void ServerLoop()
        {
            while (_running)
            {
                TcpClient client = null;
                try
                {
                    client = _listener.AcceptTcpClient();
                }
                catch
                {
                    if (!_running) break;
                    continue;
                }

                ThreadPool.QueueUserWorkItem(delegate(object state)
                {
                    HandleClient((TcpClient)state);
                }, client);
            }
        }

        private static void HandleClient(TcpClient client)
        {
            using (client)
            {
                client.ReceiveTimeout = 15000;
                client.SendTimeout = 30000;
                NetworkStream stream = null;
                try
                {
                    stream = client.GetStream();
                    string headerText = ReadHttpHeaders(stream);
                    if (string.IsNullOrEmpty(headerText))
                    {
                        return;
                    }

                    string[] lines = headerText.Split(new string[] { "\r\n" }, StringSplitOptions.None);
                    if (lines.Length == 0)
                    {
                        return;
                    }

                    string[] reqParts = lines[0].Split(' ');
                    if (reqParts.Length < 2)
                    {
                        SendText(stream, 400, "Bad Request", "text/plain", "Bad Request");
                        return;
                    }

                    string method = reqParts[0].ToUpperInvariant();
                    string rawTarget = reqParts[1];
                    string path = rawTarget;
                    string query = "";
                    int qIdx = rawTarget.IndexOf('?');
                    if (qIdx >= 0)
                    {
                        path = rawTarget.Substring(0, qIdx);
                        query = rawTarget.Substring(qIdx + 1);
                    }

                    Dictionary<string, string> headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                    for (int i = 1; i < lines.Length; i++)
                    {
                        int colon = lines[i].IndexOf(':');
                        if (colon > 0)
                        {
                            string k = lines[i].Substring(0, colon).Trim();
                            string v = lines[i].Substring(colon + 1).Trim();
                            headers[k] = v;
                        }
                    }

                    Dictionary<string, string> queryMap = ParseQueryString(query);

                    string acceptEncoding;
                    bool clientAcceptsGzip = headers.TryGetValue("Accept-Encoding", out acceptEncoding)
                        && acceptEncoding != null
                        && acceptEncoding.IndexOf("gzip", StringComparison.OrdinalIgnoreCase) >= 0;

                    if (method == "OPTIONS")
                    {
                        SendResponse(stream, 204, "No Content", "text/plain", new byte[0], "no-store", false);
                        return;
                    }

                    if (string.Equals(path, "/api/sessions", StringComparison.OrdinalIgnoreCase))
                    {
                        if (!HasValidToken(headers, queryMap))
                        {
                            SendText(stream, 403, "Forbidden", "application/json; charset=utf-8", "{\"error\":\"forbidden\"}", "no-store", false);
                            return;
                        }
                        string json = BuildSessionsJson();
                        SendText(stream, 200, "OK", "application/json; charset=utf-8", json, "no-store", clientAcceptsGzip);
                        json = null;
                        TrimSelfMemory();
                        return;
                    }

                    if (string.Equals(path, "/api/image", StringComparison.OrdinalIgnoreCase))
                    {
                        if (!HasValidToken(headers, queryMap))
                        {
                            SendText(stream, 403, "Forbidden", "text/plain", "Forbidden");
                            return;
                        }
                        string imgPath;
                        if (!queryMap.TryGetValue("path", out imgPath) || string.IsNullOrEmpty(imgPath))
                        {
                            SendText(stream, 400, "Bad Request", "text/plain", "Missing path");
                            return;
                        }
                        ServeLocalImage(stream, imgPath);
                        return;
                    }

                    string assetKey = Uri.UnescapeDataString(path).TrimStart('/');
                    if (string.IsNullOrEmpty(assetKey))
                    {
                        assetKey = "index.html";
                    }

                    byte[] payload;
                    if (!Assets.TryGetValue(assetKey, out payload))
                    {
                        if (!assetKey.Contains(".") && Assets.TryGetValue("index.html", out payload))
                        {
                            assetKey = "index.html";
                        }
                        else
                        {
                            SendText(stream, 404, "Not Found", "text/plain", "Not Found");
                            return;
                        }
                    }

                    if (string.Equals(assetKey, "index.html", StringComparison.OrdinalIgnoreCase))
                    {
                        string html = Encoding.UTF8.GetString(payload);
                        string inject = "<script>window.__FOLIO_DESKTOP__=true;window.__FOLIO_TOKEN__=\"" + SessionToken + "\";</script>";
                        int headClose = html.IndexOf("</head>", StringComparison.OrdinalIgnoreCase);
                        if (headClose >= 0)
                        {
                            html = html.Substring(0, headClose) + inject + html.Substring(headClose);
                        }
                        else
                        {
                            html = inject + html;
                        }
                        SendText(stream, 200, "OK", "text/html; charset=utf-8", html, "no-store", clientAcceptsGzip);
                        return;
                    }

                    bool isImmutable = assetKey.StartsWith("assets/", StringComparison.OrdinalIgnoreCase);
                    bool isFavicon = assetKey.StartsWith("favicon.", StringComparison.OrdinalIgnoreCase);
                    string mime = GetMimeType(assetKey);
                    bool compressAsset = clientAcceptsGzip && (mime.StartsWith("application/javascript") || mime.StartsWith("text/css") || mime.StartsWith("image/svg+xml"));
                    string cacheHeader = isImmutable ? "public, max-age=31536000, immutable" : (isFavicon ? "no-cache" : "no-store");
                    SendResponse(stream, 200, "OK", mime, payload, cacheHeader, compressAsset);
                }
                catch { }
            }
        }

        private static string ReadHttpHeaders(NetworkStream stream)
        {
            List<byte> buf = new List<byte>(1024);
            byte[] chunk = new byte[4096];
            int match = 0;
            while (buf.Count < 32768)
            {
                int remaining = 32768 - buf.Count;
                int toRead = remaining < chunk.Length ? remaining : chunk.Length;
                int read = stream.Read(chunk, 0, toRead);
                if (read <= 0)
                {
                    break;
                }
                for (int i = 0; i < read; i++)
                {
                    byte b = chunk[i];
                    buf.Add(b);
                    if ((match == 0 && b == 13) || (match == 1 && b == 10) || (match == 2 && b == 13) || (match == 3 && b == 10))
                    {
                        match++;
                        if (match == 4)
                        {
                            return Encoding.ASCII.GetString(buf.ToArray(), 0, buf.Count - 4);
                        }
                    }
                    else
                    {
                        match = (b == 13) ? 1 : 0;
                    }
                }
            }
            return string.Empty;
        }

        private static Dictionary<string, string> ParseQueryString(string query)
        {
            Dictionary<string, string> map = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            if (string.IsNullOrEmpty(query))
            {
                return map;
            }
            string[] pairs = query.Split('&');
            for (int i = 0; i < pairs.Length; i++)
            {
                string pair = pairs[i];
                if (string.IsNullOrEmpty(pair)) continue;
                int eq = pair.IndexOf('=');
                if (eq >= 0)
                {
                    string k = DecodeQueryComponent(pair.Substring(0, eq));
                    string v = DecodeQueryComponent(pair.Substring(eq + 1));
                    map[k] = v;
                }
                else
                {
                    map[DecodeQueryComponent(pair)] = "";
                }
            }
            return map;
        }

        private static string DecodeQueryComponent(string s)
        {
            return Uri.UnescapeDataString(s.Replace('+', ' '));
        }

        private static bool HasValidToken(Dictionary<string, string> headers, Dictionary<string, string> queryMap)
        {
            string tok;
            if (headers.TryGetValue("X-Folio-Token", out tok) && string.Equals(tok, SessionToken, StringComparison.Ordinal))
            {
                return true;
            }
            if (queryMap.TryGetValue("t", out tok) && string.Equals(tok, SessionToken, StringComparison.Ordinal))
            {
                return true;
            }
            return false;
        }

        private static void ServeLocalImage(NetworkStream stream, string rawPath)
        {
            string normalized = rawPath.Replace('/', Path.DirectorySeparatorChar);
            string ext = Path.GetExtension(normalized);
            if (string.IsNullOrEmpty(ext) || !AllowedImageExts.Contains(ext))
            {
                SendText(stream, 403, "Forbidden", "text/plain", "Unsupported file type");
                return;
            }
            if (!File.Exists(normalized))
            {
                SendText(stream, 404, "Not Found", "text/plain", "Image not found");
                return;
            }
            try
            {
                byte[] bytes;
                using (FileStream fs = new FileStream(normalized, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                using (MemoryStream ms = new MemoryStream())
                {
                    fs.CopyTo(ms);
                    bytes = ms.ToArray();
                }
                SendResponse(stream, 200, "OK", GetMimeType(normalized), bytes);
            }
            catch
            {
                SendText(stream, 500, "Internal Server Error", "text/plain", "Could not read image");
            }
        }

        private static string ReadSharedText(string path)
        {
            using (FileStream fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
            using (StreamReader sr = new StreamReader(fs, Encoding.UTF8, true))
            {
                return sr.ReadToEnd();
            }
        }

        private static bool ContainsJsonFieldValue(string line, string field, string value, int maxLen)
        {
            if (string.IsNullOrEmpty(line)) return false;
            int limit = maxLen < line.Length ? maxLen : line.Length;
            string compact = "\"" + field + "\":\"" + value + "\"";
            if (line.IndexOf(compact, 0, limit, StringComparison.Ordinal) >= 0) return true;
            string spaced = "\"" + field + "\": \"" + value + "\"";
            if (line.IndexOf(spaced, 0, limit, StringComparison.Ordinal) >= 0) return true;
            return false;
        }

        private static bool IsToolOrSystemEnvelope(string line, int envelopeLimit)
        {
            if (ContainsJsonFieldValue(line, "type", "message", envelopeLimit) ||
                ContainsJsonFieldValue(line, "type", "input_message", envelopeLimit) ||
                ContainsJsonFieldValue(line, "type", "output_message", envelopeLimit) ||
                ContainsJsonFieldValue(line, "record_type", "message", envelopeLimit))
            {
                return false;
            }

            return ContainsJsonFieldValue(line, "type", "function_call", envelopeLimit) ||
                   ContainsJsonFieldValue(line, "type", "function_call_output", envelopeLimit) ||
                   ContainsJsonFieldValue(line, "type", "custom_tool_call", envelopeLimit) ||
                   ContainsJsonFieldValue(line, "type", "custom_tool_call_output", envelopeLimit) ||
                   ContainsJsonFieldValue(line, "type", "local_shell_call", envelopeLimit) ||
                   ContainsJsonFieldValue(line, "type", "local_shell_call_output", envelopeLimit) ||
                   ContainsJsonFieldValue(line, "type", "reasoning", envelopeLimit) ||
                   ContainsJsonFieldValue(line, "type", "token_count", envelopeLimit) ||
                   ContainsJsonFieldValue(line, "type", "ghost_snapshot", envelopeLimit);
        }

        private static string ReadFilteredSessionContent(string path)
        {
            StringBuilder kept = new StringBuilder(4096);
            List<string> eventLines = new List<string>(32);
            List<string> fallbackLines = null;
            bool hasTypelessMeta = false;
            bool hasEventUser = false;
            bool hasEventAssistant = false;
            int nonEmptyJsonLines = 0;

            using (FileStream fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 65536))
            using (StreamReader sr = new StreamReader(fs, Encoding.UTF8, true, 65536))
            {
                string line;
                while ((line = sr.ReadLine()) != null)
                {
                    if (line.Length == 0) continue;
                    string trimmedStart = line.TrimStart();
                    if (trimmedStart.Length == 0 || trimmedStart[0] != '{') continue;
                    nonEmptyJsonLines++;

                    if (line.IndexOf("\"session_meta\"", StringComparison.Ordinal) >= 0)
                    {
                        kept.AppendLine(line);
                        continue;
                    }

                    if (!hasTypelessMeta &&
                        line.IndexOf("\"type\"", StringComparison.Ordinal) < 0 &&
                        line.IndexOf("\"id\"", StringComparison.Ordinal) >= 0 &&
                        line.IndexOf("\"role\"", StringComparison.Ordinal) < 0 &&
                        line.IndexOf("\"content\"", StringComparison.Ordinal) < 0 &&
                        !ContainsJsonFieldValue(line, "record_type", "message", line.Length))
                    {
                        hasTypelessMeta = true;
                        kept.AppendLine(line);
                        continue;
                    }

                    bool hasUserToken =
                        line.IndexOf("\"UserMessage\"", StringComparison.Ordinal) >= 0 ||
                        line.IndexOf("\"user_message\"", StringComparison.Ordinal) >= 0;
                    bool hasAssistantToken =
                        line.IndexOf("\"AgentMessage\"", StringComparison.Ordinal) >= 0 ||
                        line.IndexOf("\"agent_message\"", StringComparison.Ordinal) >= 0 ||
                        line.IndexOf("\"assistant_message\"", StringComparison.Ordinal) >= 0;

                    if (line.IndexOf("\"event_msg\"", StringComparison.Ordinal) >= 0)
                    {
                        if (hasUserToken || hasAssistantToken)
                        {
                            if (hasUserToken) hasEventUser = true;
                            if (hasAssistantToken) hasEventAssistant = true;
                            eventLines.Add(line);
                        }
                        continue;
                    }

                    if (ContainsJsonFieldValue(line, "type", "item.completed", line.Length) &&
                        (hasUserToken || hasAssistantToken))
                    {
                        if (hasUserToken) hasEventUser = true;
                        if (hasAssistantToken) hasEventAssistant = true;
                        eventLines.Add(line);
                        continue;
                    }

                    int contentIdx = line.IndexOf("\"content\"", StringComparison.Ordinal);
                    int envelopeLimit = contentIdx > 0 ? contentIdx : line.Length;

                    if ((ContainsJsonFieldValue(line, "type", "user_message", envelopeLimit) ||
                         ContainsJsonFieldValue(line, "type", "UserMessage", envelopeLimit) ||
                         ContainsJsonFieldValue(line, "type", "agent_message", envelopeLimit) ||
                         ContainsJsonFieldValue(line, "type", "AgentMessage", envelopeLimit) ||
                         ContainsJsonFieldValue(line, "type", "assistant_message", envelopeLimit)) &&
                        !IsToolOrSystemEnvelope(line, envelopeLimit))
                    {
                        if (hasUserToken) hasEventUser = true;
                        if (hasAssistantToken) hasEventAssistant = true;
                        eventLines.Add(line);
                        continue;
                    }

                    bool hasMessageRole =
                        ContainsJsonFieldValue(line, "role", "user", line.Length) ||
                        ContainsJsonFieldValue(line, "role", "assistant", line.Length);
                    bool hasMessageType =
                        ContainsJsonFieldValue(line, "type", "input_message", envelopeLimit) ||
                        ContainsJsonFieldValue(line, "type", "output_message", envelopeLimit) ||
                        ContainsJsonFieldValue(line, "type", "message", envelopeLimit) ||
                        ContainsJsonFieldValue(line, "record_type", "message", envelopeLimit);

                    if ((hasMessageRole || hasMessageType) && !IsToolOrSystemEnvelope(line, envelopeLimit))
                    {
                        if (fallbackLines == null) fallbackLines = new List<string>(32);
                        fallbackLines.Add(line);
                    }
                }
            }

            for (int i = 0; i < eventLines.Count; i++)
            {
                kept.AppendLine(eventLines[i]);
            }

            if ((!(hasEventUser && hasEventAssistant) || eventLines.Count == 0) && fallbackLines != null)
            {
                for (int i = 0; i < fallbackLines.Count; i++)
                {
                    kept.AppendLine(fallbackLines[i]);
                }
            }

            // Safety fallback: never drop non-empty small/medium legacy JSONL files if prefilter matched nothing.
            if (kept.Length == 0 && nonEmptyJsonLines > 0)
            {
                try
                {
                    FileInfo fi = new FileInfo(path);
                    if (fi.Exists && fi.Length <= 2 * 1024 * 1024)
                    {
                        using (FileStream fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 65536))
                        using (StreamReader sr = new StreamReader(fs, Encoding.UTF8, true, 65536))
                        {
                            string line;
                            while ((line = sr.ReadLine()) != null)
                            {
                                if (line.Length == 0 || line.Length > 131072) continue;
                                if (line.IndexOf("\"function_call_output\"", StringComparison.Ordinal) >= 0 ||
                                    line.IndexOf("\"encrypted_content\"", StringComparison.Ordinal) >= 0 ||
                                    line.IndexOf("\"token_count\"", StringComparison.Ordinal) >= 0)
                                {
                                    continue;
                                }
                                kept.AppendLine(line);
                            }
                        }
                    }
                }
                catch { }
            }

            return kept.ToString();
        }

        private sealed class ScannedFile
        {
            public string Name;
            public string Rel;
            public string Content;
        }

        private static string ResolveUserProfileDir()
        {
            string userProfile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            if (!string.IsNullOrWhiteSpace(userProfile))
            {
                return userProfile;
            }
            string envProfile = Environment.GetEnvironmentVariable("USERPROFILE");
            if (!string.IsNullOrWhiteSpace(envProfile))
            {
                return envProfile;
            }
            string homeDrive = Environment.GetEnvironmentVariable("HOMEDRIVE") ?? "";
            string homePath = Environment.GetEnvironmentVariable("HOMEPATH") ?? "";
            return homeDrive + homePath;
        }

        private static string BuildSessionsJson()
        {
            string codexHomeEnv = Environment.GetEnvironmentVariable("CODEX_HOME");
            string userProfile = ResolveUserProfileDir();
            string defaultCodexRoot = string.IsNullOrWhiteSpace(userProfile)
                ? ""
                : Path.Combine(userProfile, ".codex");
            string codexRoot = !string.IsNullOrWhiteSpace(codexHomeEnv)
                ? Path.GetFullPath(codexHomeEnv.Trim())
                : defaultCodexRoot;
            string sessionsDir = string.IsNullOrWhiteSpace(codexRoot)
                ? ""
                : Path.GetFullPath(Path.Combine(codexRoot, "sessions"));

            if (!string.IsNullOrWhiteSpace(defaultCodexRoot) &&
                (string.IsNullOrWhiteSpace(sessionsDir) || !Directory.Exists(sessionsDir)))
            {
                string defaultSessions = Path.GetFullPath(Path.Combine(defaultCodexRoot, "sessions"));
                if (Directory.Exists(defaultSessions))
                {
                    codexRoot = Path.GetFullPath(defaultCodexRoot);
                    sessionsDir = defaultSessions;
                }
            }

            string indexPath = string.IsNullOrWhiteSpace(codexRoot)
                ? ""
                : Path.Combine(codexRoot, "session_index.jsonl");

            bool missingDir = string.IsNullOrWhiteSpace(sessionsDir) || !Directory.Exists(sessionsDir);
            bool hasIndex = !string.IsNullOrWhiteSpace(indexPath) && File.Exists(indexPath);
            int skippedLocked = 0;

            List<ScannedFile> results = new List<ScannedFile>();

            if (hasIndex)
            {
                try
                {
                    string idxContent = ReadSharedText(indexPath);
                    results.Add(new ScannedFile { Name = "session_index.jsonl", Rel = "session_index.jsonl", Content = idxContent });
                }
                catch
                {
                    skippedLocked++;
                }
            }

            if (!missingDir)
            {
                List<string> jsonlPaths = new List<string>();
                HashSet<string> visitedDirs = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                CollectJsonlFiles(sessionsDir, jsonlPaths, visitedDirs);
                ScannedFile[] parallelResults = new ScannedFile[jsonlPaths.Count];

                Parallel.For(0, jsonlPaths.Count, delegate(int i)
                {
                    string fullPath = jsonlPaths[i];
                    try
                    {
                        string content = ReadFilteredSessionContent(fullPath);
                        if (content.Length == 0)
                        {
                            return;
                        }
                        string rel = fullPath;
                        if (fullPath.StartsWith(sessionsDir, StringComparison.OrdinalIgnoreCase))
                        {
                            rel = fullPath.Substring(sessionsDir.Length).TrimStart('\\', '/');
                        }
                        parallelResults[i] = new ScannedFile
                        {
                            Name = Path.GetFileName(fullPath),
                            Rel = rel.Replace('\\', '/'),
                            Content = content
                        };
                    }
                    catch
                    {
                        Interlocked.Increment(ref skippedLocked);
                    }
                });

                for (int i = 0; i < parallelResults.Length; i++)
                {
                    if (parallelResults[i] != null)
                    {
                        results.Add(parallelResults[i]);
                    }
                }
            }

            StringBuilder sb = new StringBuilder(65536);
            sb.Append("{\"sessionsDir\":");
            AppendJsonString(sb, sessionsDir);
            sb.Append(",\"hasIndex\":");
            sb.Append(hasIndex ? "true" : "false");
            sb.Append(",\"missingDir\":");
            sb.Append(missingDir ? "true" : "false");
            sb.Append(",\"files\":[");

            bool first = true;
            for (int i = 0; i < results.Count; i++)
            {
                ScannedFile item = results[i];
                AppendFileEntry(sb, ref first, item.Name, item.Rel, item.Content);
            }

            sb.Append("],\"skippedLocked\":");
            sb.Append(skippedLocked);
            sb.Append("}");
            return sb.ToString();
        }

        private static void CollectJsonlFiles(string dir, List<string> outList, HashSet<string> visitedDirs)
        {
            string canonical;
            try
            {
                canonical = Path.GetFullPath(dir);
            }
            catch
            {
                return;
            }
            if (!visitedDirs.Add(canonical))
            {
                return;
            }

            try
            {
                string[] files = Directory.GetFiles(canonical, "*.jsonl");
                for (int i = 0; i < files.Length; i++)
                {
                    string f = files[i];
                    if (f.EndsWith(".jsonl", StringComparison.OrdinalIgnoreCase))
                    {
                        outList.Add(f);
                    }
                }
            }
            catch { }

            try
            {
                string[] subdirs = Directory.GetDirectories(canonical);
                for (int i = 0; i < subdirs.Length; i++)
                {
                    CollectJsonlFiles(subdirs[i], outList, visitedDirs);
                }
            }
            catch { }
        }

        private static void AppendFileEntry(StringBuilder sb, ref bool first, string name, string rel, string content)
        {
            if (!first) sb.Append(',');
            first = false;
            sb.Append("{\"name\":");
            AppendJsonString(sb, name);
            sb.Append(",\"relativePath\":");
            AppendJsonString(sb, rel);
            sb.Append(",\"content\":");
            AppendJsonString(sb, content);
            sb.Append('}');
        }

        private static void AppendJsonString(StringBuilder sb, string value)
        {
            sb.Append('"');
            if (value != null && value.Length > 0)
            {
                int runStart = 0;
                int len = value.Length;
                for (int i = 0; i < len; i++)
                {
                    char c = value[i];
                    if (c == '"' || c == '\\' || c < 0x20)
                    {
                        if (i > runStart)
                        {
                            sb.Append(value, runStart, i - runStart);
                        }
                        switch (c)
                        {
                            case '"': sb.Append("\\\""); break;
                            case '\\': sb.Append("\\\\"); break;
                            case '\b': sb.Append("\\b"); break;
                            case '\f': sb.Append("\\f"); break;
                            case '\n': sb.Append("\\n"); break;
                            case '\r': sb.Append("\\r"); break;
                            case '\t': sb.Append("\\t"); break;
                            default: sb.AppendFormat("\\u{0:x4}", (int)c); break;
                        }
                        runStart = i + 1;
                    }
                }
                if (len > runStart)
                {
                    sb.Append(value, runStart, len - runStart);
                }
            }
            sb.Append('"');
        }

        private static void SendText(NetworkStream stream, int status, string reason, string contentType, string body)
        {
            SendText(stream, status, reason, contentType, body, "no-store", false);
        }

        private static void SendText(NetworkStream stream, int status, string reason, string contentType, string body, string cacheControl, bool allowGzip)
        {
            byte[] bytes = Encoding.UTF8.GetBytes(body);
            SendResponse(stream, status, reason, contentType, bytes, cacheControl, allowGzip);
        }

        private static void SendResponse(NetworkStream stream, int status, string reason, string contentType, byte[] body)
        {
            SendResponse(stream, status, reason, contentType, body, "no-store", false);
        }

        private static void SendResponse(NetworkStream stream, int status, string reason, string contentType, byte[] body, string cacheControl, bool allowGzip)
        {
            bool useGzip = false;
            byte[] outBody = body;
            if (allowGzip && body.Length >= 1024)
            {
                using (MemoryStream ms = new MemoryStream(body.Length / 2))
                {
                    using (GZipStream gz = new GZipStream(ms, CompressionLevel.Fastest, true))
                    {
                        gz.Write(body, 0, body.Length);
                    }
                    if (ms.Length < body.Length)
                    {
                        outBody = ms.ToArray();
                        useGzip = true;
                    }
                }
            }

            StringBuilder hdr = new StringBuilder(256);
            hdr.AppendFormat("HTTP/1.1 {0} {1}\r\n", status, reason);
            hdr.AppendFormat("Content-Type: {0}\r\n", contentType);
            hdr.AppendFormat("Content-Length: {0}\r\n", outBody.Length);
            if (useGzip)
            {
                hdr.Append("Content-Encoding: gzip\r\n");
            }
            hdr.AppendFormat("Cache-Control: {0}\r\n", cacheControl);
            hdr.Append("Connection: close\r\n\r\n");

            byte[] hdrBytes = Encoding.ASCII.GetBytes(hdr.ToString());
            stream.Write(hdrBytes, 0, hdrBytes.Length);
            if (outBody.Length > 0)
            {
                stream.Write(outBody, 0, outBody.Length);
            }
        }

        private static string GetMimeType(string path)
        {
            string ext = Path.GetExtension(path).ToLowerInvariant();
            switch (ext)
            {
                case ".html":
                case ".htm": return "text/html; charset=utf-8";
                case ".js":
                case ".mjs": return "application/javascript; charset=utf-8";
                case ".css": return "text/css; charset=utf-8";
                case ".json": return "application/json; charset=utf-8";
                case ".svg": return "image/svg+xml";
                case ".png": return "image/png";
                case ".jpg":
                case ".jpeg": return "image/jpeg";
                case ".webp": return "image/webp";
                case ".gif": return "image/gif";
                case ".bmp": return "image/bmp";
                case ".ico": return "image/x-icon";
                case ".woff2": return "font/woff2";
                case ".woff": return "font/woff";
                default: return "application/octet-stream";
            }
        }

        private static BrowserMatch FindChromiumBrowser()
        {
            string pf = Environment.GetEnvironmentVariable("ProgramFiles") ?? "";
            string pf86 = Environment.GetEnvironmentVariable("ProgramFiles(x86)") ?? "";
            string la = Environment.GetEnvironmentVariable("LOCALAPPDATA") ?? "";
            string roam = Environment.GetEnvironmentVariable("APPDATA") ?? "";
            string pd = Environment.GetEnvironmentVariable("ProgramData") ?? "";
            string up = Environment.GetEnvironmentVariable("USERPROFILE") ?? "";

            List<KeyValuePair<string, string[]>> candidates = new List<KeyValuePair<string, string[]>>();
            candidates.Add(new KeyValuePair<string, string[]>("Microsoft Edge", new string[] { Combine(pf86, @"Microsoft\Edge\Application\msedge.exe"), Combine(pf, @"Microsoft\Edge\Application\msedge.exe"), Combine(la, @"Microsoft\Edge\Application\msedge.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Microsoft Edge Beta", new string[] { Combine(pf86, @"Microsoft\Edge Beta\Application\msedge.exe"), Combine(pf, @"Microsoft\Edge Beta\Application\msedge.exe"), Combine(la, @"Microsoft\Edge Beta\Application\msedge.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Microsoft Edge Dev", new string[] { Combine(pf86, @"Microsoft\Edge Dev\Application\msedge.exe"), Combine(pf, @"Microsoft\Edge Dev\Application\msedge.exe"), Combine(la, @"Microsoft\Edge Dev\Application\msedge.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Microsoft Edge Canary", new string[] { Combine(la, @"Microsoft\Edge SxS\Application\msedge.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Google Chrome", new string[] { Combine(pf, @"Google\Chrome\Application\chrome.exe"), Combine(pf86, @"Google\Chrome\Application\chrome.exe"), Combine(la, @"Google\Chrome\Application\chrome.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Google Chrome Beta", new string[] { Combine(pf, @"Google\Chrome Beta\Application\chrome.exe"), Combine(pf86, @"Google\Chrome Beta\Application\chrome.exe"), Combine(la, @"Google\Chrome Beta\Application\chrome.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Google Chrome Dev", new string[] { Combine(pf, @"Google\Chrome Dev\Application\chrome.exe"), Combine(pf86, @"Google\Chrome Dev\Application\chrome.exe"), Combine(la, @"Google\Chrome Dev\Application\chrome.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Google Chrome Canary", new string[] { Combine(la, @"Google\Chrome SxS\Application\chrome.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Brave", new string[] { Combine(pf, @"BraveSoftware\Brave-Browser\Application\brave.exe"), Combine(pf86, @"BraveSoftware\Brave-Browser\Application\brave.exe"), Combine(la, @"BraveSoftware\Brave-Browser\Application\brave.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Brave Beta", new string[] { Combine(pf, @"BraveSoftware\Brave-Browser-Beta\Application\brave.exe"), Combine(pf86, @"BraveSoftware\Brave-Browser-Beta\Application\brave.exe"), Combine(la, @"BraveSoftware\Brave-Browser-Beta\Application\brave.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Brave Nightly", new string[] { Combine(pf, @"BraveSoftware\Brave-Browser-Nightly\Application\brave.exe"), Combine(pf86, @"BraveSoftware\Brave-Browser-Nightly\Application\brave.exe"), Combine(la, @"BraveSoftware\Brave-Browser-Nightly\Application\brave.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Vivaldi", new string[] { Combine(la, @"Vivaldi\Application\vivaldi.exe"), Combine(pf, @"Vivaldi\Application\vivaldi.exe"), Combine(pf86, @"Vivaldi\Application\vivaldi.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Vivaldi Snapshot", new string[] { Combine(la, @"Vivaldi Snapshot\Application\vivaldi.exe"), Combine(pf, @"Vivaldi Snapshot\Application\vivaldi.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Opera", new string[] { Combine(la, @"Programs\Opera\opera.exe"), Combine(pf, @"Opera\opera.exe"), Combine(pf86, @"Opera\opera.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Opera GX", new string[] { Combine(la, @"Programs\Opera GX\opera.exe"), Combine(pf, @"Opera GX\opera.exe"), Combine(pf86, @"Opera GX\opera.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Opera Beta", new string[] { Combine(la, @"Programs\Opera beta\opera.exe"), Combine(pf, @"Opera beta\opera.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Opera Developer", new string[] { Combine(la, @"Programs\Opera developer\opera.exe"), Combine(pf, @"Opera developer\opera.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Opera Air", new string[] { Combine(la, @"Programs\Opera Air\opera.exe"), Combine(pf, @"Opera Air\opera.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Opera Neon", new string[] { Combine(la, @"Programs\Opera Neon\opera.exe"), Combine(pf, @"Opera Neon\opera.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Chromium", new string[] { Combine(pf, @"Chromium\Application\chrome.exe"), Combine(pf86, @"Chromium\Application\chrome.exe"), Combine(la, @"Chromium\Application\chrome.exe"), Combine(pf, @"Chromium\chrome.exe"), Combine(la, @"Chromium\chrome.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Ungoogled Chromium", new string[] { Combine(pf, @"Ungoogled Chromium\chrome.exe"), Combine(la, @"Ungoogled Chromium\chrome.exe"), Combine(pf, @"ungoogled-chromium\chrome.exe"), Combine(la, @"ungoogled-chromium\chrome.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Thorium", new string[] { Combine(la, @"Thorium\Application\thorium.exe"), Combine(pf, @"Thorium\Application\thorium.exe"), Combine(pf86, @"Thorium\Application\thorium.exe"), Combine(la, @"Programs\Thorium\thorium.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Supermium", new string[] { Combine(pf, @"Supermium\chrome.exe"), Combine(pf86, @"Supermium\chrome.exe"), Combine(la, @"Supermium\chrome.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Cromite", new string[] { Combine(pf, @"Cromite\chrome.exe"), Combine(la, @"Cromite\chrome.exe"), Combine(la, @"Programs\Cromite\chrome.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Helium", new string[] { Combine(la, @"imput\Helium\Application\chrome.exe"), Combine(pf, @"imput\Helium\Application\chrome.exe"), Combine(la, @"Programs\Helium\helium.exe"), Combine(pf, @"Helium\helium.exe"), Combine(la, @"Helium\Application\helium.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Iridium", new string[] { Combine(pf, @"Iridium\iridium.exe"), Combine(pf86, @"Iridium\iridium.exe"), Combine(la, @"Iridium\iridium.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("SRWare Iron", new string[] { Combine(pf, @"SRWare Iron (64-Bit)\chrome.exe"), Combine(pf, @"SRWare Iron\chrome.exe"), Combine(pf86, @"SRWare Iron\chrome.exe"), Combine(la, @"SRWare Iron\chrome.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Yandex Browser", new string[] { Combine(la, @"Yandex\YandexBrowser\Application\browser.exe"), Combine(pf, @"Yandex\YandexBrowser\Application\browser.exe"), Combine(pf86, @"Yandex\YandexBrowser\Application\browser.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Yandex Browser Beta", new string[] { Combine(la, @"Yandex\YandexBrowser Beta\Application\browser.exe"), Combine(pf, @"Yandex\YandexBrowser Beta\Application\browser.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Naver Whale", new string[] { Combine(pf, @"Naver\Naver Whale\Application\whale.exe"), Combine(pf86, @"Naver\Naver Whale\Application\whale.exe"), Combine(la, @"Naver\Naver Whale\Application\whale.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Samsung Internet", new string[] { Combine(pf, @"Samsung\Samsung Internet\Application\samsunginternet.exe"), Combine(la, @"Samsung\Samsung Internet\Application\samsunginternet.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Cent Browser", new string[] { Combine(la, @"CentBrowser\Application\chrome.exe"), Combine(pf, @"CentBrowser\Application\chrome.exe"), Combine(pf86, @"CentBrowser\Application\chrome.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Slimjet", new string[] { Combine(pf, @"Slimjet\slimjet.exe"), Combine(pf86, @"Slimjet\slimjet.exe"), Combine(la, @"Slimjet\slimjet.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Coc Coc", new string[] { Combine(pf, @"CocCoc\Browser\Application\browser.exe"), Combine(pf86, @"CocCoc\Browser\Application\browser.exe"), Combine(la, @"CocCoc\Browser\Application\browser.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Avast Secure Browser", new string[] { Combine(pf, @"AVAST Software\Browser\Application\AvastBrowser.exe"), Combine(pf86, @"AVAST Software\Browser\Application\AvastBrowser.exe"), Combine(la, @"AVAST Software\Browser\Application\AvastBrowser.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("AVG Secure Browser", new string[] { Combine(pf, @"AVG\Browser\Application\AVGBrowser.exe"), Combine(pf86, @"AVG\Browser\Application\AVGBrowser.exe"), Combine(la, @"AVG\Browser\Application\AVGBrowser.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("CCleaner Browser", new string[] { Combine(pf, @"CCleaner Browser\Application\CCleanerBrowser.exe"), Combine(pf86, @"CCleaner Browser\Application\CCleanerBrowser.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Norton Private Browser", new string[] { Combine(pf, @"Norton\Browser\Application\NortonBrowser.exe"), Combine(pf86, @"Norton\Browser\Application\NortonBrowser.exe"), Combine(la, @"Norton\Browser\Application\NortonBrowser.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Comodo Dragon", new string[] { Combine(pf, @"Comodo\Dragon\dragon.exe"), Combine(pf86, @"Comodo\Dragon\dragon.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Epic Privacy Browser", new string[] { Combine(la, @"Epic Privacy Browser\Installer\epic.exe"), Combine(la, @"Epic Privacy Browser\epic.exe"), Combine(pf, @"Epic Privacy Browser\epic.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Ghost Browser", new string[] { Combine(la, @"GhostBrowser\Application\ghost.exe"), Combine(pf, @"GhostBrowser\Application\ghost.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Zoho Ulaa", new string[] { Combine(la, @"Zoho\Ulaa\Application\ulaa.exe"), Combine(pf, @"Zoho\Ulaa\Application\ulaa.exe"), Combine(pf86, @"Zoho\Ulaa\Application\ulaa.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Sidekick", new string[] { Combine(la, @"Sidekick\Application\sidekick.exe"), Combine(pf, @"Sidekick\Application\sidekick.exe"), Combine(la, @"Programs\Sidekick\sidekick.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Wavebox", new string[] { Combine(la, @"WaveboxApp\Application\wavebox.exe"), Combine(pf, @"WaveboxApp\Application\wavebox.exe"), Combine(pf, @"Wavebox\wavebox.exe"), Combine(la, @"Programs\Wavebox\wavebox.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Shift", new string[] { Combine(la, @"Programs\shift\Shift.exe"), Combine(pf, @"Shift\Shift.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Blisk", new string[] { Combine(la, @"Blisk\Application\blisk.exe"), Combine(pf, @"Blisk\Application\blisk.exe"), Combine(pf86, @"Blisk\Application\blisk.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Polypane", new string[] { Combine(la, @"Programs\Polypane\Polypane.exe"), Combine(pf, @"Polypane\Polypane.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Island", new string[] { Combine(pf, @"Island\Island\Application\island.exe"), Combine(la, @"Island\Island\Application\island.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Perplexity Comet", new string[] { Combine(la, @"Perplexity\Comet\Application\comet.exe"), Combine(pf, @"Perplexity\Comet\Application\comet.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Dia", new string[] { Combine(la, @"Dia\Application\Dia.exe"), Combine(pf, @"Dia\Application\Dia.exe"), Combine(la, @"Microsoft\WindowsApps\Dia.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Arc", new string[] { Combine(la, @"Arc\Application\Arc.exe"), Combine(pf, @"Arc\Application\Arc.exe"), Combine(la, @"Microsoft\WindowsApps\Arc.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Tempest Browser", new string[] { Combine(la, @"Tempest\Browser\Application\tempest.exe"), Combine(pf, @"Tempest\Browser\Application\tempest.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Aloha Browser", new string[] { Combine(pf, @"Aloha Mobile\Aloha\aloha.exe"), Combine(la, @"Aloha Mobile\Aloha\aloha.exe"), Combine(pf86, @"Aloha Mobile\Aloha\aloha.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Viasat Browser", new string[] { Combine(pf, @"Viasat\Viasat Browser\Application\viasatbrowser.exe"), Combine(la, @"Viasat\Viasat Browser\Application\viasatbrowser.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Colibri", new string[] { Combine(pf, @"Colibri\colibri.exe"), Combine(la, @"Colibri\colibri.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Catsxp", new string[] { Combine(pf, @"CatsxpSoftware\Catsxp-Browser\Application\catsxp.exe"), Combine(la, @"CatsxpSoftware\Catsxp-Browser\Application\catsxp.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Twinkstar", new string[] { Combine(pf, @"Twinkstar\twinkstar.exe"), Combine(la, @"Twinkstar\twinkstar.exe"), Combine(pf86, @"Twinkstar\twinkstar.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Kinza", new string[] { Combine(la, @"Kinza\Application\kinza.exe"), Combine(pf, @"Kinza\Application\kinza.exe"), Combine(pf86, @"Kinza\Application\kinza.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Sleipnir", new string[] { Combine(pf, @"Fenrir Inc\Sleipnir5\bin\sleipnir.exe"), Combine(pf86, @"Fenrir Inc\Sleipnir5\bin\sleipnir.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Maxthon", new string[] { Combine(la, @"Maxthon\Application\Maxthon.exe"), Combine(pf, @"Maxthon\Application\Maxthon.exe"), Combine(pf86, @"Maxthon\Application\Maxthon.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("QQ Browser", new string[] { Combine(pf, @"Tencent\QQBrowser\QQBrowser.exe"), Combine(pf86, @"Tencent\QQBrowser\QQBrowser.exe"), Combine(la, @"Tencent\QQBrowser\QQBrowser.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("360 Secure Browser", new string[] { Combine(roam, @"360se6\Application\360se.exe"), Combine(la, @"360\360se6\Application\360se.exe"), Combine(pf86, @"360\360se6\Application\360se.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("360 Extreme Browser", new string[] { Combine(la, @"360Chrome\Chrome\Application\360chrome.exe"), Combine(pf86, @"360\360Chrome\Chrome\Application\360chrome.exe"), Combine(la, @"360ChromeX\Chrome\Application\360ChromeX.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Sogou Explorer", new string[] { Combine(pf86, @"Sogou\SogouExplorer\SogouExplorer.exe"), Combine(la, @"Sogou\SogouExplorer\SogouExplorer.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("UC Browser", new string[] { Combine(pf86, @"UCBrowser\Application\UCBrowser.exe"), Combine(la, @"UCBrowser\Application\UCBrowser.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Baidu Browser", new string[] { Combine(pf86, @"baidubrowser\baidubrowser.exe"), Combine(la, @"baidubrowser\baidubrowser.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("2345 Explorer", new string[] { Combine(pf86, @"2345Soft\2345Explorer\2345Explorer.exe"), Combine(la, @"2345Soft\2345Explorer\2345Explorer.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Liebao", new string[] { Combine(pf86, @"liebao\liebao.exe"), Combine(la, @"liebao\liebao.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Mail.Ru Atom", new string[] { Combine(la, @"Mail.Ru\Atom\Application\atom.exe"), Combine(pf, @"Mail.Ru\Atom\Application\atom.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Torch", new string[] { Combine(la, @"Torch\Application\torch.exe"), Combine(pf86, @"Torch\Application\torch.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Orbitum", new string[] { Combine(la, @"Orbitum\Application\orbitum.exe"), Combine(pf86, @"Orbitum\Application\orbitum.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Qianxin Browser", new string[] { Combine(pf, @"Qianxin\SafeBrowser\Application\qaxbrowser.exe"), Combine(pf86, @"Qianxin\SafeBrowser\Application\qaxbrowser.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("CryptoTab Browser", new string[] { Combine(la, @"CryptoTab Browser\Application\browser.exe"), Combine(pf, @"CryptoTab Browser\Application\browser.exe"), Combine(pf86, @"CryptoTab Browser\Application\browser.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Herond", new string[] { Combine(la, @"HerondLabs\Herond-Browser\Application\herond.exe"), Combine(pf, @"HerondLabs\Herond-Browser\Application\herond.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Mises Browser", new string[] { Combine(la, @"Mises\Application\mises.exe"), Combine(pf, @"Mises\Application\mises.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Chedot", new string[] { Combine(la, @"Chedot\Application\chedot.exe"), Combine(pf86, @"Chedot\Application\chedot.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Coowon", new string[] { Combine(la, @"Coowon\Coowon\Application\coowon.exe"), Combine(pf86, @"Coowon\Coowon\Application\coowon.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("DCBrowser", new string[] { Combine(la, @"DCBrowser\Application\DCBrowser.exe"), Combine(pf86, @"DCBrowser\Application\DCBrowser.exe") }));
            candidates.Add(new KeyValuePair<string, string[]>("Chrome (ProgramData)", new string[] { Combine(pd, @"Google\Chrome\Application\chrome.exe") }));

            foreach (KeyValuePair<string, string[]> entry in candidates)
            {
                foreach (string path in entry.Value)
                {
                    if (!string.IsNullOrEmpty(path) && File.Exists(path))
                    {
                        return new BrowserMatch { Name = entry.Key, Path = path };
                    }
                }
            }

            Dictionary<string, string> exeLookup = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            string[][] regExes = new string[][]
            {
                new string[] { "Microsoft Edge", "msedge.exe" },
                new string[] { "Google Chrome", "chrome.exe" },
                new string[] { "Brave", "brave.exe" },
                new string[] { "Vivaldi", "vivaldi.exe" },
                new string[] { "Opera", "opera.exe" },
                new string[] { "Thorium", "thorium.exe" },
                new string[] { "Helium", "helium.exe" },
                new string[] { "Iridium", "iridium.exe" },
                new string[] { "Yandex / Coc Coc", "browser.exe" },
                new string[] { "Naver Whale", "whale.exe" },
                new string[] { "Samsung Internet", "samsunginternet.exe" },
                new string[] { "Slimjet", "slimjet.exe" },
                new string[] { "Avast Secure Browser", "AvastBrowser.exe" },
                new string[] { "AVG Secure Browser", "AVGBrowser.exe" },
                new string[] { "CCleaner Browser", "CCleanerBrowser.exe" },
                new string[] { "Norton Private Browser", "NortonBrowser.exe" },
                new string[] { "Comodo Dragon", "dragon.exe" },
                new string[] { "Epic Privacy Browser", "epic.exe" },
                new string[] { "Ghost Browser", "ghost.exe" },
                new string[] { "Zoho Ulaa", "ulaa.exe" },
                new string[] { "Sidekick", "sidekick.exe" },
                new string[] { "Wavebox", "wavebox.exe" },
                new string[] { "Shift", "Shift.exe" },
                new string[] { "Blisk", "blisk.exe" },
                new string[] { "Polypane", "Polypane.exe" },
                new string[] { "Island", "island.exe" },
                new string[] { "Perplexity Comet", "comet.exe" },
                new string[] { "Dia", "Dia.exe" },
                new string[] { "Arc", "Arc.exe" },
                new string[] { "Tempest Browser", "tempest.exe" },
                new string[] { "Aloha Browser", "aloha.exe" },
                new string[] { "Viasat Browser", "viasatbrowser.exe" },
                new string[] { "Colibri", "colibri.exe" },
                new string[] { "Catsxp", "catsxp.exe" },
                new string[] { "Twinkstar", "twinkstar.exe" },
                new string[] { "Kinza", "kinza.exe" },
                new string[] { "Sleipnir", "sleipnir.exe" },
                new string[] { "Maxthon", "Maxthon.exe" },
                new string[] { "QQ Browser", "QQBrowser.exe" },
                new string[] { "360 Secure Browser", "360se.exe" },
                new string[] { "360 Extreme Browser", "360chrome.exe" },
                new string[] { "360 Extreme Browser X", "360ChromeX.exe" },
                new string[] { "Sogou Explorer", "SogouExplorer.exe" },
                new string[] { "UC Browser", "UCBrowser.exe" },
                new string[] { "Baidu Browser", "baidubrowser.exe" },
                new string[] { "2345 Explorer", "2345Explorer.exe" },
                new string[] { "Liebao", "liebao.exe" },
                new string[] { "Mail.Ru Atom", "atom.exe" },
                new string[] { "Torch", "torch.exe" },
                new string[] { "Orbitum", "orbitum.exe" },
                new string[] { "Qianxin Browser", "qaxbrowser.exe" },
                new string[] { "CryptoTab Browser", "cryptotabbrowser.exe" },
                new string[] { "Herond", "herond.exe" },
                new string[] { "Mises Browser", "mises.exe" },
                new string[] { "Chedot", "chedot.exe" },
                new string[] { "Coowon", "coowon.exe" },
                new string[] { "DCBrowser", "DCBrowser.exe" },
                new string[] { "Baidu Spark", "spark.exe" },
                new string[] { "Prisma Access Browser", "pab.exe" }
            };

            foreach (string[] rk in regExes)
            {
                if (!exeLookup.ContainsKey(rk[1]))
                {
                    exeLookup[rk[1]] = rk[0];
                }
            }

            RegistryKey[] roots = new RegistryKey[] { Registry.LocalMachine, Registry.CurrentUser };
            foreach (string[] rk in regExes)
            {
                foreach (RegistryKey root in roots)
                {
                    try
                    {
                        using (RegistryKey key = root.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\" + rk[1]))
                        {
                            if (key != null)
                            {
                                string val = (key.GetValue(null) as string ?? "").Trim().Trim('"');
                                if (!string.IsNullOrEmpty(val) && File.Exists(val))
                                {
                                    return new BrowserMatch { Name = rk[0], Path = val };
                                }
                            }
                        }
                    }
                    catch { }
                }
            }

            foreach (RegistryKey root in roots)
            {
                try
                {
                    using (RegistryKey smi = root.OpenSubKey(@"SOFTWARE\Clients\StartMenuInternet"))
                    {
                        if (smi == null) continue;
                        string[] subNames = smi.GetSubKeyNames();
                        foreach (string sub in subNames)
                        {
                            try
                            {
                                using (RegistryKey cmdKey = smi.OpenSubKey(sub + @"\shell\open\command"))
                                {
                                    if (cmdKey == null) continue;
                                    string rawCmd = cmdKey.GetValue(null) as string ?? "";
                                    string exePath = ExtractExePath(rawCmd);
                                    if (!string.IsNullOrEmpty(exePath) && File.Exists(exePath))
                                    {
                                        string leaf = Path.GetFileName(exePath);
                                        string matchedName;
                                        if (exeLookup.TryGetValue(leaf, out matchedName))
                                        {
                                            return new BrowserMatch { Name = matchedName, Path = exePath };
                                        }
                                    }
                                }
                            }
                            catch { }
                        }
                    }
                }
                catch { }
            }

            string pathEnv = Environment.GetEnvironmentVariable("PATH") ?? "";
            string[] pathDirs = pathEnv.Split(';');
            foreach (string[] rk in regExes)
            {
                foreach (string dir in pathDirs)
                {
                    if (string.IsNullOrWhiteSpace(dir)) continue;
                    try
                    {
                        string candidate = Path.Combine(dir.Trim().Trim('"'), rk[1]);
                        if (File.Exists(candidate))
                        {
                            return new BrowserMatch { Name = rk[0], Path = candidate };
                        }
                    }
                    catch { }
                }
            }

            string[] scoopRoots = new string[] { Combine(up, @"scoop\apps") };
            foreach (string sr in scoopRoots)
            {
                if (!string.IsNullOrEmpty(sr) && Directory.Exists(sr))
                {
                    try
                    {
                        foreach (string appDir in Directory.GetDirectories(sr))
                        {
                            string cur = Path.Combine(appDir, "current");
                            if (!Directory.Exists(cur)) continue;
                            foreach (string[] rk in regExes)
                            {
                                string exe = Path.Combine(cur, rk[1]);
                                if (File.Exists(exe))
                                {
                                    return new BrowserMatch { Name = rk[0] + " (Scoop)", Path = exe };
                                }
                            }
                        }
                    }
                    catch { }
                }
            }

            string pwMatch = FindNestedExe(Combine(la, "ms-playwright"), "chromium", "chrome.exe", 3);
            if (pwMatch != null) return new BrowserMatch { Name = "Chromium (Playwright)", Path = pwMatch };

            string pupMatch = FindNestedExe(Combine(up, @".cache\puppeteer\chrome"), "", "chrome.exe", 3);
            if (pupMatch != null) return new BrowserMatch { Name = "Chrome (Puppeteer)", Path = pupMatch };

            string waMatch = FindNestedExe(Combine(pf, "WindowsApps"), "TheBrowserCompany.Arc", "Arc.exe", 1);
            if (waMatch != null) return new BrowserMatch { Name = "Arc", Path = waMatch };

            return null;
        }

        private static string Combine(string root, string rel)
        {
            if (string.IsNullOrEmpty(root)) return "";
            return Path.Combine(root, rel);
        }

        private static string ExtractExePath(string rawCmd)
        {
            Match m1 = Regex.Match(rawCmd, "^\\s*\"([^\"]+\\.exe)\"", RegexOptions.IgnoreCase);
            if (m1.Success) return m1.Groups[1].Value;
            Match m2 = Regex.Match(rawCmd, "^\\s*([^\\s]+\\.exe)", RegexOptions.IgnoreCase);
            if (m2.Success) return m2.Groups[1].Value;
            return "";
        }

        private static string FindNestedExe(string rootDir, string folderFilter, string fileName, int maxDepth)
        {
            if (string.IsNullOrEmpty(rootDir) || !Directory.Exists(rootDir) || maxDepth < 0) return null;
            try
            {
                string direct = Path.Combine(rootDir, fileName);
                if (File.Exists(direct)) return direct;
            }
            catch { }

            if (maxDepth == 0) return null;
            try
            {
                foreach (string sub in Directory.GetDirectories(rootDir))
                {
                    if (!string.IsNullOrEmpty(folderFilter))
                    {
                        string leaf = Path.GetFileName(sub);
                        if (leaf.IndexOf(folderFilter, StringComparison.OrdinalIgnoreCase) < 0 && maxDepth >= 3)
                        {
                            continue;
                        }
                    }
                    string hit = FindNestedExe(sub, "", fileName, maxDepth - 1);
                    if (hit != null) return hit;
                }
            }
            catch { }
            return null;
        }
    }

    internal sealed class HostForm : Form
    {
        private const int WM_SETICON = 0x0080;
        private static readonly IntPtr ICON_SMALL = new IntPtr(0);
        private static readonly IntPtr ICON_BIG = new IntPtr(1);
        private IntPtr _bigIconHandle = IntPtr.Zero;
        private IntPtr _smallIconHandle = IntPtr.Zero;

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern uint PrivateExtractIcons(
            string lpszFile,
            int nIconIndex,
            int cxIcon,
            int cyIcon,
            out IntPtr phicon,
            out uint piconid,
            uint nIcons,
            uint flags
        );

        [DllImport("user32.dll", CharSet = CharSet.Auto)]
        private static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern bool DestroyIcon(IntPtr hIcon);

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            try
            {
                uint iconId;
                if (_bigIconHandle == IntPtr.Zero)
                {
                    PrivateExtractIcons(Application.ExecutablePath, 0, 256, 256, out _bigIconHandle, out iconId, 1, 0);
                }
                if (_smallIconHandle == IntPtr.Zero)
                {
                    PrivateExtractIcons(Application.ExecutablePath, 0, 32, 32, out _smallIconHandle, out iconId, 1, 0);
                }
                if (_bigIconHandle != IntPtr.Zero)
                {
                    SendMessage(Handle, WM_SETICON, ICON_BIG, _bigIconHandle);
                }
                if (_smallIconHandle != IntPtr.Zero)
                {
                    SendMessage(Handle, WM_SETICON, ICON_SMALL, _smallIconHandle);
                }
            }
            catch { }
        }

        public HostForm(string browserName, string appUrl)
        {
            Text = "Folio";
            BackColor = Color.Black;
            ForeColor = Color.White;
            FormBorderStyle = FormBorderStyle.FixedSingle;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            ClientSize = new Size(380, 176);

            try
            {
                uint iconId;
                if (PrivateExtractIcons(Application.ExecutablePath, 0, 256, 256, out _bigIconHandle, out iconId, 1, 0) > 0 && _bigIconHandle != IntPtr.Zero)
                {
                    SendMessage(Handle, WM_SETICON, ICON_BIG, _bigIconHandle);
                }
                if (PrivateExtractIcons(Application.ExecutablePath, 0, 32, 32, out _smallIconHandle, out iconId, 1, 0) > 0 && _smallIconHandle != IntPtr.Zero)
                {
                    SendMessage(Handle, WM_SETICON, ICON_SMALL, _smallIconHandle);
                }
                if (_bigIconHandle == IntPtr.Zero)
                {
                    Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
                }
            }
            catch
            {
                try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
            }

            Label title = new Label();
            title.Text = "Folio";
            title.Font = new Font("Times New Roman", 24f, FontStyle.Regular);
            title.ForeColor = Color.White;
            title.Location = new Point(24, 18);
            title.AutoSize = true;
            Controls.Add(title);

            Label sub = new Label();
            sub.Text = "Running locally via " + browserName + "\r\n" + appUrl;
            sub.Font = new Font("Consolas", 8.5f, FontStyle.Regular);
            sub.ForeColor = Color.FromArgb(163, 163, 163);
            sub.Location = new Point(26, 68);
            sub.Size = new Size(330, 36);
            Controls.Add(sub);

            Button openBtn = new Button();
            openBtn.Text = "OPEN FOLIO";
            openBtn.FlatStyle = FlatStyle.Flat;
            openBtn.FlatAppearance.BorderColor = Color.White;
            openBtn.BackColor = Color.White;
            openBtn.ForeColor = Color.Black;
            openBtn.Font = new Font("Segoe UI", 8.5f, FontStyle.Bold);
            openBtn.Location = new Point(26, 118);
            openBtn.Size = new Size(154, 34);
            openBtn.Cursor = Cursors.Hand;
            openBtn.Click += delegate
            {
                try
                {
                    ProcessStartInfo psi = new ProcessStartInfo();
                    psi.FileName = appUrl;
                    psi.UseShellExecute = true;
                    Process.Start(psi);
                }
                catch { }
            };
            Controls.Add(openBtn);

            Button quitBtn = new Button();
            quitBtn.Text = "QUIT";
            quitBtn.FlatStyle = FlatStyle.Flat;
            quitBtn.FlatAppearance.BorderColor = Color.FromArgb(82, 82, 82);
            quitBtn.BackColor = Color.Black;
            quitBtn.ForeColor = Color.White;
            quitBtn.Font = new Font("Segoe UI", 8.5f, FontStyle.Regular);
            quitBtn.Location = new Point(192, 118);
            quitBtn.Size = new Size(162, 34);
            quitBtn.Cursor = Cursors.Hand;
            quitBtn.Click += delegate
            {
                Close();
            };
            Controls.Add(quitBtn);

            Deactivate += delegate
            {
                Program.TrimSelfMemory();
            };
            Resize += delegate
            {
                if (WindowState == FormWindowState.Minimized)
                {
                    Program.TrimSelfMemory();
                }
            };
        }

        protected override void Dispose(bool disposing)
        {
            if (_bigIconHandle != IntPtr.Zero)
            {
                DestroyIcon(_bigIconHandle);
                _bigIconHandle = IntPtr.Zero;
            }
            if (_smallIconHandle != IntPtr.Zero)
            {
                DestroyIcon(_smallIconHandle);
                _smallIconHandle = IntPtr.Zero;
            }
            base.Dispose(disposing);
        }
    }
}
