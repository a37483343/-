using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

namespace AiCanvasDesktop
{
    internal static class Program
    {
        internal const string AppName = "AI牛肉丸画布";
        private const string Host = "127.0.0.1";
        private const int Port = 5176;
        private const string ResourcePublicZip = "ai-canvas-public.zip";
        private const string ResourceWebView2Core = "Microsoft.Web.WebView2.Core.dll";
        private const string ResourceWebView2WinForms = "Microsoft.Web.WebView2.WinForms.dll";
        private const string ResourceWebView2Loader = "WebView2Loader.dll";

        [STAThread]
        private static void Main()
        {
            AppDomain.CurrentDomain.AssemblyResolve += ResolveEmbeddedAssembly;
            ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;

            string publicRoot;
            try
            {
                PrepareWebView2Loader();
                publicRoot = PreparePublicRoot();
            }
            catch (Exception ex)
            {
                MessageBox.Show("Could not prepare embedded desktop resources.\r\n\r\n" + ex.Message, AppName, MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }

            LocalServer server = new LocalServer(publicRoot, Host, Port);
            try
            {
                server.Start();
            }
            catch (Exception ex)
            {
                MessageBox.Show("Could not start local desktop server on " + Host + ":" + Port + ".\r\n\r\n" + ex.Message, AppName, MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            try
            {
                Type formType = typeof(Program).Assembly.GetType("AiCanvasDesktop.MainForm", true);
                Form form = (Form)Activator.CreateInstance(formType, new object[] { "http://" + Host + ":" + Port + "/" });
                Application.Run(form);
            }
            finally
            {
                server.Stop();
            }
        }

        private static Assembly ResolveEmbeddedAssembly(object sender, ResolveEventArgs args)
        {
            string simpleName = new AssemblyName(args.Name).Name;
            string resourceName = null;
            if (simpleName == "Microsoft.Web.WebView2.Core")
            {
                resourceName = ResourceWebView2Core;
            }
            else if (simpleName == "Microsoft.Web.WebView2.WinForms")
            {
                resourceName = ResourceWebView2WinForms;
            }

            if (resourceName == null)
            {
                return null;
            }

            using (Stream stream = typeof(Program).Assembly.GetManifestResourceStream(resourceName))
            {
                if (stream == null)
                {
                    return null;
                }

                byte[] bytes = new byte[stream.Length];
                stream.Read(bytes, 0, bytes.Length);
                return Assembly.Load(bytes);
            }
        }

        private static void PrepareWebView2Loader()
        {
            string runtimeDir = Path.Combine(CacheRoot(), "runtime");
            Directory.CreateDirectory(runtimeDir);
            string loaderPath = Path.Combine(runtimeDir, ResourceWebView2Loader);
            ExtractResourceToFile(ResourceWebView2Loader, loaderPath);
            SetDllDirectory(runtimeDir);
        }

        private static string PreparePublicRoot()
        {
            string publicRoot = Path.Combine(CacheRoot(), "public");
            string markerPath = Path.Combine(publicRoot, ".package");
            string packageId;
            using (Stream zipStream = typeof(Program).Assembly.GetManifestResourceStream(ResourcePublicZip))
            {
                if (zipStream == null)
                {
                    string sidecarPublic = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "public");
                    if (File.Exists(Path.Combine(sidecarPublic, "index.html")))
                    {
                        return sidecarPublic;
                    }
                    throw new InvalidOperationException("Embedded public package was not found.");
                }
                packageId = "0.1.0-" + zipStream.Length.ToString();
            }

            if (File.Exists(Path.Combine(publicRoot, "index.html")) && File.Exists(markerPath) && File.ReadAllText(markerPath) == packageId)
            {
                return publicRoot;
            }

            if (Directory.Exists(publicRoot))
            {
                Directory.Delete(publicRoot, true);
            }
            Directory.CreateDirectory(publicRoot);

            using (Stream zipStream = typeof(Program).Assembly.GetManifestResourceStream(ResourcePublicZip))
            using (ZipArchive archive = new ZipArchive(zipStream, ZipArchiveMode.Read))
            {
                foreach (ZipArchiveEntry entry in archive.Entries)
                {
                    string targetPath = Path.GetFullPath(Path.Combine(publicRoot, entry.FullName.Replace('/', Path.DirectorySeparatorChar)));
                    if (!targetPath.StartsWith(publicRoot, StringComparison.OrdinalIgnoreCase))
                    {
                        continue;
                    }

                    if (entry.Name.Length == 0)
                    {
                        Directory.CreateDirectory(targetPath);
                    }
                    else
                    {
                        Directory.CreateDirectory(Path.GetDirectoryName(targetPath));
                        entry.ExtractToFile(targetPath, true);
                    }
                }
            }

            File.WriteAllText(markerPath, packageId);
            return publicRoot;
        }

        private static void ExtractResourceToFile(string resourceName, string targetPath)
        {
            using (Stream stream = typeof(Program).Assembly.GetManifestResourceStream(resourceName))
            {
                if (stream == null)
                {
                    throw new InvalidOperationException("Embedded resource was not found: " + resourceName);
                }

                using (FileStream output = File.Create(targetPath))
                {
                    stream.CopyTo(output);
                }
            }
        }

        private static string CacheRoot()
        {
            return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "AI Canvas Desktop");
        }

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool SetDllDirectory(string lpPathName);
    }

    internal sealed class MainForm : Form
    {
        private readonly string _url;
        private readonly WebView2 _webView;

        public MainForm(string url)
        {
            _url = url;
            Text = Program.AppName;
            StartPosition = FormStartPosition.CenterScreen;
            MinimumSize = new Size(980, 640);
            Size = new Size(1280, 820);

            _webView = new WebView2();
            _webView.Dock = DockStyle.Fill;
            Controls.Add(_webView);
        }

        protected override async void OnLoad(EventArgs e)
        {
            base.OnLoad(e);
            try
            {
                string userDataFolder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "AI Canvas Desktop", "webview2");
                Directory.CreateDirectory(userDataFolder);
                CoreWebView2Environment environment = await CoreWebView2Environment.CreateAsync(null, userDataFolder);
                await _webView.EnsureCoreWebView2Async(environment);
                CoreWebView2Settings settings = _webView.CoreWebView2.Settings;
                settings.AreDefaultContextMenusEnabled = true;
                settings.AreDevToolsEnabled = false;
                settings.IsStatusBarEnabled = false;
                _webView.Source = new Uri(_url);
            }
            catch (Exception ex)
            {
                MessageBox.Show("WebView2 Runtime is required to run the desktop EXE.\r\n\r\n" + ex.Message, Program.AppName, MessageBoxButtons.OK, MessageBoxIcon.Error);
                Close();
            }
        }
    }

    internal sealed class LocalServer
    {
        private const string GeminiOrigin = "https://generativelanguage.googleapis.com";
        private readonly string _root;
        private readonly string _host;
        private readonly int _port;
        private HttpListener _listener;
        private Thread _thread;
        private volatile bool _stopping;

        public LocalServer(string root, string host, int port)
        {
            _root = Path.GetFullPath(root);
            _host = host;
            _port = port;
        }

        public void Start()
        {
            _listener = new HttpListener();
            _listener.Prefixes.Add("http://" + _host + ":" + _port + "/");
            _listener.Start();
            _thread = new Thread(ListenLoop);
            _thread.IsBackground = true;
            _thread.Start();
        }

        public void Stop()
        {
            _stopping = true;
            try
            {
                if (_listener != null)
                {
                    _listener.Stop();
                    _listener.Close();
                }
            }
            catch
            {
            }
        }

        private void ListenLoop()
        {
            while (!_stopping)
            {
                try
                {
                    HttpListenerContext context = _listener.GetContext();
                    ThreadPool.QueueUserWorkItem(delegate { Handle(context); });
                }
                catch
                {
                    if (!_stopping)
                    {
                        Thread.Sleep(100);
                    }
                }
            }
        }

        private void Handle(HttpListenerContext context)
        {
            try
            {
                if (context.Request.HttpMethod == "OPTIONS")
                {
                    WriteOptions(context.Response);
                    return;
                }

                string path = context.Request.Url.AbsolutePath;
                if (path.StartsWith("/__gemini", StringComparison.OrdinalIgnoreCase))
                {
                    ProxyGemini(context);
                    return;
                }

                ServeStatic(context);
            }
            catch (Exception ex)
            {
                WriteText(context.Response, 500, "Internal server error: " + ex.Message);
            }
        }

        private static void WriteOptions(HttpListenerResponse response)
        {
            response.StatusCode = 204;
            response.Headers["Access-Control-Allow-Origin"] = "*";
            response.Headers["Access-Control-Allow-Methods"] = "GET,POST,PUT,PATCH,DELETE,OPTIONS";
            response.Headers["Access-Control-Allow-Headers"] = "*";
            response.Close();
        }

        private void ServeStatic(HttpListenerContext context)
        {
            if (context.Request.HttpMethod != "GET" && context.Request.HttpMethod != "HEAD")
            {
                WriteText(context.Response, 405, "Method not allowed");
                return;
            }

            string assetPath = ResolveAssetPath(context.Request.Url.AbsolutePath);
            if (assetPath == null)
            {
                WriteText(context.Response, 404, "Not found");
                return;
            }

            string contentType = ContentType(assetPath);
            FileInfo file = new FileInfo(assetPath);
            context.Response.StatusCode = 200;
            context.Response.ContentType = contentType;
            context.Response.ContentLength64 = file.Length;
            context.Response.Headers["Cache-Control"] = Path.GetFileName(assetPath).Equals("index.html", StringComparison.OrdinalIgnoreCase)
                ? "no-store"
                : "public, max-age=31536000, immutable";

            if (context.Request.HttpMethod == "HEAD")
            {
                context.Response.Close();
                return;
            }

            using (FileStream input = File.OpenRead(assetPath))
            {
                input.CopyTo(context.Response.OutputStream);
            }
            context.Response.Close();
        }

        private string ResolveAssetPath(string requestPath)
        {
            string relative = Uri.UnescapeDataString(requestPath.TrimStart('/')).Replace('/', Path.DirectorySeparatorChar);
            if (relative.Length == 0)
            {
                relative = "index.html";
            }

            string candidate = Path.GetFullPath(Path.Combine(_root, relative));
            if (!candidate.StartsWith(_root, StringComparison.OrdinalIgnoreCase))
            {
                return null;
            }

            if (File.Exists(candidate))
            {
                return candidate;
            }

            if (!Path.HasExtension(relative))
            {
                string index = Path.Combine(_root, "index.html");
                return File.Exists(index) ? index : null;
            }

            return null;
        }

        private void ProxyGemini(HttpListenerContext context)
        {
            string rawUrl = context.Request.RawUrl;
            string targetPath = rawUrl.Substring("/__gemini".Length);
            HttpWebRequest request = (HttpWebRequest)WebRequest.Create(GeminiOrigin + targetPath);
            request.Method = context.Request.HttpMethod;
            request.Timeout = 45000;
            request.ReadWriteTimeout = 45000;
            request.AllowAutoRedirect = false;

            CopyRequestHeaders(context.Request, request);

            if (context.Request.HasEntityBody)
            {
                using (Stream output = request.GetRequestStream())
                {
                    context.Request.InputStream.CopyTo(output);
                }
            }

            try
            {
                using (HttpWebResponse response = (HttpWebResponse)request.GetResponse())
                {
                    WriteProxyResponse(context.Response, response);
                }
            }
            catch (WebException ex)
            {
                HttpWebResponse response = ex.Response as HttpWebResponse;
                if (response != null)
                {
                    using (response)
                    {
                        WriteProxyResponse(context.Response, response);
                    }
                }
                else
                {
                    WriteText(context.Response, 502, "Gemini proxy request failed: " + ex.Message);
                }
            }
        }

        private static void CopyRequestHeaders(HttpListenerRequest source, HttpWebRequest target)
        {
            target.ContentType = source.ContentType;
            target.Accept = source.Headers["Accept"];
            target.UserAgent = source.UserAgent;

            foreach (string key in source.Headers.AllKeys)
            {
                if (key == null || IsRestrictedRequestHeader(key))
                {
                    continue;
                }

                try
                {
                    target.Headers[key] = source.Headers[key];
                }
                catch
                {
                }
            }
        }

        private static bool IsRestrictedRequestHeader(string key)
        {
            string name = key.ToLowerInvariant();
            return name == "host"
                || name == "connection"
                || name == "content-length"
                || name == "content-type"
                || name == "accept"
                || name == "user-agent"
                || name == "expect"
                || name == "proxy-connection"
                || name == "transfer-encoding";
        }

        private static void WriteProxyResponse(HttpListenerResponse output, HttpWebResponse input)
        {
            output.StatusCode = (int)input.StatusCode;
            output.ContentType = input.ContentType;
            output.Headers["Access-Control-Allow-Origin"] = "*";
            using (Stream inputStream = input.GetResponseStream())
            {
                if (inputStream != null)
                {
                    inputStream.CopyTo(output.OutputStream);
                }
            }
            output.Close();
        }

        private static void WriteText(HttpListenerResponse response, int statusCode, string text)
        {
            byte[] bytes = System.Text.Encoding.UTF8.GetBytes(text);
            response.StatusCode = statusCode;
            response.ContentType = "text/plain; charset=utf-8";
            response.ContentLength64 = bytes.Length;
            response.OutputStream.Write(bytes, 0, bytes.Length);
            response.Close();
        }

        private static string ContentType(string path)
        {
            string extension = Path.GetExtension(path).ToLowerInvariant();
            if (extension == ".css") return "text/css; charset=utf-8";
            if (extension == ".html") return "text/html; charset=utf-8";
            if (extension == ".js") return "text/javascript; charset=utf-8";
            if (extension == ".json") return "application/json; charset=utf-8";
            if (extension == ".png") return "image/png";
            if (extension == ".svg") return "image/svg+xml";
            if (extension == ".webp") return "image/webp";
            return "application/octet-stream";
        }
    }
}
