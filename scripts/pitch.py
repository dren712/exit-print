"""Build one continuous narration, matching stills and soft captions from the recorded issue."""
from pathlib import Path
import subprocess
import wave
import os

scenes = [
    ('challenge', 'If you sold a hundred thousand dollars of Giga or Pippin, which would quote more? Giga has the larger market cap. Let’s pick it.'),
    ('result', 'In this snapshot, Pippin quoted over twelve thousand more U S D C. Exit Print lets you play five matchups and share the question before the answer.'),
    ('ladder', 'Change the size, and the story changes. At a hundred dollars the gap is less than a dollar. At ten thousand dollars it’s about two hundred and fifty two.'),
    ('evidence', 'The quiz highlights the widest gaps. The report counts every pair within twenty five percent by market cap. At a hundred thousand dollars, the smaller token led in thirteen of twenty eight pairs. That’s a small sample, not a trading rule.'),
    ('audit', 'Check the evidence yourself. Coin Gecko supplies prices and market caps. We verify mint decimals on Solana and request exact input Jupiter quotes. They were recorded seconds apart, not executed. Download the issue to reproduce the comparison.')
]
def run(*args, **kwargs):
    subprocess.run(args,check=True,**kwargs)
def tc(t):
    return f'00:{int(t//60):02}:{int(t%60):02},{int(t*1000)%1000:03}'

voice=Path('assets/pitch.wav')
text=' '.join(s for _,s in scenes)
if not voice.exists():
    run('piper','-m',os.environ['MODEL'],'-f',str(voice),input=text.encode())
with wave.open(str(voice)) as audio:
    duration=audio.getnframes()/audio.getframerate()
track=[]
captions=[]
count=0
for name, sentence in scenes:
    words=sentence.split()
    frame=duration/len(text.split())
    track.extend([f"file '{name}.png'",f'duration {len(words)*frame}'])
    for i in range(0,len(words),11):
        chunk=words[i:i+11]
        captions.append(f'{len(captions)+1}\n{tc(count*frame)} --> {tc((count+len(chunk))*frame)}\n{" ".join(chunk)}\n')
        count+=len(chunk)
Path('assets/frames.txt').write_text('\n'.join(track+["file 'audit.png'"])+'\n')
Path('assets/pitch.srt').write_text('\n'.join(captions))
run('ffmpeg','-loglevel','error','-y','-f','concat','-i','assets/frames.txt','-i',str(voice),
    '-i','assets/pitch.srt','-c:s','mov_text','-c:a','aac','-vf','fps=24,tpad=stop_mode=clone:stop_duration=1','-c:v','libx264','-threads','3',
    '-tune','stillimage','-pix_fmt','yuv420p','-t',str(duration),'-movflags','+faststart','assets/Exit-Print.mp4')
