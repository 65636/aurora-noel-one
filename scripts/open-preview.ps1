$ErrorActionPreference = 'Stop'
$project = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$vite = Join-Path $project 'node_modules\vite\bin\vite.js'
$package = (Get-Content -LiteralPath (Join-Path $project 'package.json') -Raw | ConvertFrom-Json).name
$probePath = '@fs/' + $project.Replace('\','/') + '/package.json'
$fallbackNode = 'C:\Program Files\WindowsApps\OpenAI.CodexPrimaryRuntime.v26-1130-1169-0_26.1130.1169.0_x64__3k8sg7r9htsxt\dependencies\node\bin\node.exe'
$stdout = Join-Path ([IO.Path]::GetTempPath()) "aurora-noel-preview-$PID.log"
$stderr = Join-Path ([IO.Path]::GetTempPath()) "aurora-noel-preview-$PID.err.log"

Add-Type -AssemblyName System.Net.Http
$handler = [System.Net.Http.HttpClientHandler]::new()
$handler.UseProxy = $false
$client = [System.Net.Http.HttpClient]::new($handler)
$client.Timeout = [TimeSpan]::FromMilliseconds(850)

function Test-Preview([string]$url) {
  try {
    $data = $client.GetStringAsync($url + $probePath).GetAwaiter().GetResult() | ConvertFrom-Json
    $data.name -eq $package
  } catch {
    $false
  }
}

try {
  $server = $null
  $url = $null
  foreach ($port in 5173..5176) {
    $address = "http://127.0.0.1:$port/"
    if (Test-Preview $address) {
      $url = $address
      break
    }
  }
  if (!$url) {
    $node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
    if (!$node) {
      try {
        $runtime = Get-AppxPackage -Name 'OpenAI.CodexPrimaryRuntime*' -ErrorAction Stop |
          Sort-Object Version -Descending | Select-Object -First 1
        if ($runtime) { $node = Join-Path $runtime.InstallLocation 'dependencies\node\bin\node.exe' }
      } catch {}
    }
    if (!$node -or !(Test-Path -LiteralPath $node -PathType Leaf)) { $node = $fallbackNode }
    if (!(Test-Path -LiteralPath $node -PathType Leaf)) { throw '找不到 Node.js。' }
    if (!(Test-Path -LiteralPath $vite -PathType Leaf)) { throw '项目缺少 Vite 依赖。' }

    $serverArgs = @('"{0}"' -f $vite) + @('--host', '127.0.0.1', '--port', '5173')
    $startParameters = @{
      FilePath = $node; ArgumentList = $serverArgs; WorkingDirectory = $project; WindowStyle = 'Hidden'
      PassThru = $true; RedirectStandardOutput = $stdout; RedirectStandardError = $stderr
    }
    $server = Start-Process @startParameters
    $deadline = [DateTime]::UtcNow.AddSeconds(20)
    while ([DateTime]::UtcNow -lt $deadline) {
      if ($server.HasExited) { break }
      $output = Get-Content -LiteralPath $stdout -Raw -ErrorAction SilentlyContinue
      if ($output -match 'http://127\.0\.0\.1:\d+/') {
        $address = $Matches[0]
        if (Test-Preview $address) { $url = $address; break }
      }
      Start-Sleep -Milliseconds 180
    }
    if (!$url) { throw "本地预览没有启动。日志位于 $stderr" }
  }
  try {
    Start-Process -FilePath $url -WindowStyle Normal -ErrorAction Stop
  } catch {
    $edge = Join-Path ([Environment]::GetFolderPath('ProgramFilesX86')) 'Microsoft\Edge\Application\msedge.exe'
    if (!(Test-Path -LiteralPath $edge -PathType Leaf)) { throw "无法打开默认浏览器。预览地址为 $url" }
    Start-Process -FilePath $edge -ArgumentList @('--new-tab',$url) -WindowStyle Normal
  }
  Write-Output $url
  if ($server) { $server.WaitForExit() }
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  (New-Object -ComObject WScript.Shell).Popup($_.Exception.Message, 15, 'Aurora-Noel 本地预览', 16) | Out-Null
  exit 1
} finally {
  $client.Dispose()
}


