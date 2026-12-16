"""Open the self-contained frontend demo with Python's standard library."""
import argparse
import functools
import http.server
from pathlib import Path
import webbrowser


def main():
    here=Path(__file__).resolve().parent
    default=here if (here/'index.html').is_file() else here.parents[1]/'dist'
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--directory',type=Path,default=default)
    args=parser.parse_args()
    if not (args.directory/'index.html').is_file():
        parser.error('找不到演示首页。请先解压完整静态包，或执行前端构建。')
    handler=functools.partial(http.server.SimpleHTTPRequestHandler,directory=str(args.directory))
    with http.server.ThreadingHTTPServer(('127.0.0.1',0),handler) as server:
        url=f'http://127.0.0.1:{server.server_port}/#/home'
        print('知学工作台阶段十六静态演示：'+url,flush=True)
        print('浏览器内可直接体验；仅监听本机。关闭此窗口或按Ctrl+C停止。',flush=True)
        webbrowser.open(url)
        try:server.serve_forever()
        except KeyboardInterrupt:pass


if __name__=='__main__':main()
