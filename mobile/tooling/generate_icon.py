from PIL import Image, ImageDraw
from pathlib import Path
p=Path("mobile/assets");p.mkdir(parents=True,exist_ok=True)
im=Image.new("RGBA",(1024,1024),(8,13,21,255));d=ImageDraw.Draw(im)
d.rounded_rectangle((42,42,982,982),radius=190,outline=(216,184,117,255),width=24)
d.line([(175,710),(370,470),(520,585),(820,250)],fill=(216,184,117,255),width=58,joint="curve")
d.line([(675,250),(820,250),(820,395)],fill=(216,184,117,255),width=58)
for x,y in [(175,710),(370,470),(520,585),(820,250)]: d.ellipse((x-23,y-23,x+23,y+23),fill=(244,225,183,255))
im.save(p/"app_icon.png")