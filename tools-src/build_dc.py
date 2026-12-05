#!/usr/bin/env python3
"""把設計工具的 .dc.html 轉成可在 GitHub Pages 執行的一般網頁。
用法：build_dc.py <來源資料夾> <輸出資料夾> <教具名稱>
來源資料夾裡的 Main.dc.html 會變成 index.html，其他畫面變成小寫檔名 .html。"""
import json, os, re, sys, html, hashlib

src, dst, tool_name = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(dst, exist_ok=True)
files = sorted(f for f in os.listdir(src) if f.endswith('.dc.html'))

def page_name(f):
    stem = f[:-len('.dc.html')]
    return 'index.html' if stem == 'Main' else stem.lower() + '.html'

names = {f: page_name(f) for f in files}
lite = os.path.join(os.path.dirname(os.path.abspath(dst)), 'dc-lite.js')
ver = hashlib.sha1(open(lite, 'rb').read()).hexdigest()[:8]

for f in files:
    s = open(os.path.join(src, f), encoding='utf-8').read()
    title = re.search(r'<title>(.*?)</title>', s, re.S).group(1).strip()
    body = re.search(r'<x-dc>(.*)</x-dc>', s, re.S).group(1)
    helmet_m = re.search(r'<helmet>(.*?)</helmet>', body, re.S)
    helmet = helmet_m.group(1) if helmet_m else ''
    tpl = body[helmet_m.end():] if helmet_m else body
    m = re.search(r'<script type="text/x-dc" data-dc-script(?: data-props=\'(.*?)\')?>(.*?)</script>', s, re.S)
    props_raw = m.group(1) or '{}'
    logic = m.group(2)
    props = json.loads(html.unescape(props_raw))
    pv = props.get('$preview', {'width': 1440, 'height': 860})
    w, h = pv['width'], pv['height']
    # 畫面之間的連結
    for a, b in names.items():
        tpl = tpl.replace(f'href="{a}"', f'href="{b}"').replace(f"href='{a}'", f"href='{b}'")
    is_main = names[f] == 'index.html'
    back_href = '../' if is_main else 'index.html'
    back_text = '← Tim地科教具' if is_main else f'← 回到{tool_name}'
    full_title = title if title == tool_name else f'{title}｜{tool_name}'
    out = f'''<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(full_title)}｜Tim地科教具</title>
<meta name="theme-color" content="#0e1a2b">
<link rel="icon" href="../icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="../apple-touch-icon.png">
<meta property="og:title" content="{html.escape(full_title)}｜Tim地科教具">
<meta name="description" content="Tim地科教具：{html.escape(tool_name)}，給教師使用的地球科學互動教具。">
<meta property="og:type" content="website">
<meta property="og:description" content="Tim地科教具：{html.escape(tool_name)}，給教師使用的地球科學互動教具。">
<meta property="og:url" content="https://timlee-001.github.io/tim-earth-science/{os.path.basename(os.path.normpath(dst))}/{'' if names[f]=='index.html' else names[f]}">
<meta property="og:image" content="https://timlee-001.github.io/tim-earth-science/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="https://timlee-001.github.io/tim-earth-science/og-image.png">
{helmet.strip()}
<style>
html,body{{height:100%;margin:0;overflow:hidden;background:#0e1a2b}}
.dc-top{{position:fixed;left:0;right:0;top:0;height:36px;display:flex;align-items:center;padding:0 14px;background:#0e1a2b;z-index:5}}
.dc-top a{{color:#cfd8e3;font:500 14px/1 "Noto Sans TC","PingFang TC",system-ui,sans-serif;text-decoration:none;display:inline-flex;align-items:center;min-height:32px}}
.dc-top a:hover{{color:#f5c451}}
#dc-stage{{position:fixed;left:0;right:0;top:36px;bottom:0;overflow:hidden}}
#dc-root{{position:absolute;left:0;top:0;width:{w}px;height:{h}px;transform-origin:0 0}}
.dc-rotate{{display:none;position:fixed;left:16px;right:16px;bottom:24px;padding:14px 16px;border-radius:12px;background:#18283e;color:#eef1f5;font:500 15px/1.6 "Noto Sans TC","PingFang TC",system-ui,sans-serif;text-align:center;z-index:6}}
@media (orientation:portrait) and (max-width:700px){{.dc-rotate{{display:block}}}}
</style>
</head>
<body>
<div class="dc-top"><a href="{back_href}">{back_text}</a></div>
<div class="dc-rotate">把手機轉成橫向，畫面會更大、更好操作</div>
<div id="dc-stage"><div id="dc-root" data-w="{w}" data-h="{h}"></div></div>
<template id="dc-tpl">{tpl}</template>
<script type="text/plain" id="dc-logic" data-props='{props_raw}'>{logic}</script>
<script src="../dc-lite.js?v={ver}"></script>
</body>
</html>
'''
    open(os.path.join(dst, names[f]), 'w', encoding='utf-8').write(out)
    print(f, '->', names[f], f'{w}x{h}')
