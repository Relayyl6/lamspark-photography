import urllib.request
import re
import json

url = "https://drive.google.com/drive/folders/1zVPGRFPRvnqHf_Mjv4Df-4w0VEpHHIvl"
req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"})
with urllib.request.urlopen(req, timeout=15) as resp:
    html = resp.read().decode('utf-8', errors='ignore')

# Search for filenames or image urls in html
matches = re.findall(r'(\[[^\]]*?\.(?:jpg|jpeg|png|webp|JPG|PNG)[^\]]*?\])', html)
print(f"Filename matches: {len(matches)}")
for m in matches[:10]:
    print("M:", m[:150])

# Search for googleusercontent or drive file ids
thumbs = re.findall(r'https://[^\"]*?googleusercontent[^\"]*', html)
print(f"Thumb matches: {len(thumbs)}")
for t in thumbs[:5]:
    print("T:", t)
