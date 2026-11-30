import urllib.request
import re

folders = [
    ('1sv_4IWv1aq2OSiLCWyAcrPBS6KZ3P46X', 'KOYE'),
    ('1zVPGRFPRvnqHf_Mjv4Df-4w0VEpHHIvl', 'IGNINAKE'),
    ('1t9MO9kqH8zMCgp58qHklUf92Sc9CywAM', 'BRIBENA'),
    ('1dVDyoPq_if4o8zuq5CcVTOslTU1PaWAM', 'EFKAS'),
    ('1thPZpCSCC6yKOYLVaWEh7tcMmo9IcSb0', 'JESSICA')
]

for fid, name in folders:
    url = f'https://drive.google.com/drive/folders/{fid}'
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'})
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            html = resp.read().decode('utf-8', errors='ignore')
            m1 = re.findall(r'\["([a-zA-Z0-9_-]{25,45})",\["(.*?\.jpe?g|.*?\.png)"', html, re.IGNORECASE)
            m2 = re.findall(r'"([a-zA-Z0-9_-]{28,35})".{1,100}?([\w\-]+\.(?:jpe?g|png))', html, re.IGNORECASE)
            print(f'{name}: pattern1={len(m1)}, pattern2={len(m2)}')
            if m1:
                print('  m1 sample:', m1[:3])
            elif m2:
                print('  m2 sample:', m2[:3])
            else:
                # print any file extensions in html
                exts = re.findall(r'[\w\-]{3,40}\.(?:jpe?g|png|webp)', html, re.IGNORECASE)
                print(f'  raw filenames found: {len(exts)}', set(exts)[:5])
    except Exception as e:
        print(f'{name}: {e}')
