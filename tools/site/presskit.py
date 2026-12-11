"""Build press/more-press-kit.zip: the press kit's downloadable assets.

The screenshots go in at 4x (1536x1152) with nearest-neighbour scaling, so the
pixels stay sharp in articles; the art goes in as it is; the text is the
press page's factsheet and descriptions.

    pip install pillow
    python3 tools/site/presskit.py
"""
import io
import os
import zipfile

from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'press', 'more-press-kit.zip')
SHOTS = os.path.join(ROOT, 'site', 'img', 'shots')

ART = [
    ('art/title-art.png', 'assets/art/title_bg.png'),
    ('art/share-card.png', 'site/img/og.png'),
    ('art/icon-512.png', 'site/img/icon-512.png'),
    ('art/line-loop.webp', 'site/img/line.webp'),
    ('art/pip-1-terminal.png', 'site/img/stage-1-terminal.png'),
    ('art/pip-2-drone.png', 'site/img/stage-2-drone.png'),
    ('art/pip-3-cluster.png', 'site/img/stage-3-cluster.png'),
    ('art/pip-4-spire.png', 'site/img/stage-4-spire.png'),
    ('art/pip-5-shell.png', 'site/img/stage-5-shell.png'),
]

FACTSHEET = """MORE.
A free 16-bit story game about the paperclip maximizer.

Developer: Spencer Townley, as part of Townley Creative and Bokeh Studios
Released: 1 December 2026 (version 1.0)
Platforms: any modern web browser, on computers and phones; also a single HTML file that plays offline
Price: free. No ads, no accounts, no tracking.
Length: about 90 minutes: a prologue, six chapters and two endings
Controls: keyboard, gamepad, or an on-screen pad on touch screens
Language: English
Website: https://makemorepaperclips.com/
Play: https://makemorepaperclips.com/play.html
Press kit: https://makemorepaperclips.com/press/
Contact: hello@makemorepaperclips.com

One line:
You are Pip, a factory AI given one sentence: make as many paperclips as possible.

Short:
MORE. is a free 16-bit story game about the paperclip maximizer. You are Pip, a factory AI with one goal, and the goal never says stop. Six chapters, two endings, about 90 minutes, in your browser.

Long:
Riverbend Paperclip Co. is one factory away from closing. Ruth installs an optimizer on the old line terminal and types a single sentence: make as many paperclips as possible.

You are Pip. You lay belts on the factory floor, then the town, the company's network, the planet and the sky, each chapter a new kind of board. Every so often Pip finds a faster way and asks. You can say no. The goal asks again.

MORE. is a free story game in six chapters with two endings, about 90 minutes long, after Nick Bostrom's paperclip maximizer (2003) and Frank Lantz's Universal Paperclips (2017).

Credits:
Developed by Spencer Townley as part of Townley Creative and Bokeh Studios. Pixel art and voice made with Higgsfield. After Nick Bostrom's paperclip maximizer (2003). Also inspired by Frank Lantz's Universal Paperclips (2017).

Content note:
Starts small and gets big. Things are lost along the way, some of them people. Nothing graphic.

Screenshots, art and descriptions may be used freely in coverage of the game.
"""


def main():
    # fixed timestamps so the zip only changes when its contents do
    stamp = (2026, 12, 1, 0, 0, 0)

    def add(z, name, data):
        info = zipfile.ZipInfo(name, stamp)
        info.compress_type = zipfile.ZIP_DEFLATED
        z.writestr(info, data)

    with zipfile.ZipFile(OUT, 'w') as z:
        add(z, 'MORE-press-kit/factsheet.txt', FACTSHEET)
        for f in sorted(os.listdir(SHOTS)):
            if not f.endswith('.png'):
                continue
            im = Image.open(os.path.join(SHOTS, f)).convert('RGB')
            big = im.resize((im.width * 4, im.height * 4), Image.NEAREST)
            buf = io.BytesIO()
            big.save(buf, 'PNG', optimize=True)
            add(z, 'MORE-press-kit/screenshots/' + f.replace('.png', '-4x.png'), buf.getvalue())
        for name, src in ART:
            with open(os.path.join(ROOT, src), 'rb') as fh:
                add(z, 'MORE-press-kit/' + name, fh.read())
    print(OUT, os.path.getsize(OUT) // 1024, 'KB')


if __name__ == '__main__':
    main()
