"""Make a smaller PDF font for common Chinese text. No customer data is used."""
from pathlib import Path
import sys
from fontTools import subset
from fontTools.ttLib import TTFont


def make_font(folder):
    # GB 2312, Latin, punctuation, currencies, math symbols and fullwidth forms.
    points = set(range(0x20, 0x250))
    for first, last in [(0x2000, 0x2700), (0x3000, 0x3040), (0xFF00, 0xFFF0)]:
        points.update(range(first, last))
    for lead in range(0xA1, 0xF8):
        for trail in range(0xA1, 0xFF):
            points.update(map(ord, bytes([lead, trail]).decode('gb2312', 'ignore')))
    font = TTFont(folder / 'NotoSansSC.ttf', recalcTimestamp=False)
    options = subset.Options()
    options.hinting = False
    options.layout_features = []
    options.drop_tables += ['GSUB', 'GPOS', 'BASE', 'GDEF', 'vhea', 'vmtx', 'VORG']
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(unicodes=points)
    subsetter.subset(font)
    dest = folder / 'report-sc-v1.ttf'
    font.save(dest)
    chars = TTFont(dest).getBestCmap()
    if not all(ord(c) in chars for c in '中文报告…□—·，。') or dest.stat().st_size > 4_500_000:
        raise ValueError('Unexpected report font coverage or size')
    print(f'Report font: {len(chars)} characters, {dest.stat().st_size} bytes')


if __name__ == '__main__':
    make_font(Path(sys.argv[1]))
