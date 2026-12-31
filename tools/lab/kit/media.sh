#!/bin/zsh
# media.sh [damaged]: makes the German test film or silent MKV recovery fixtures.
RUN=${REPLIK_RUN:-/tmp/replik-lab}; mkdir -p $RUN/media; cd $RUN/media || exit 1
if [[ $1 == damaged ]]; then
  mkdir -p kino-fixtures; cd kino-fixtures || exit 1
  ffmpeg -loglevel error -y -f lavfi -i testsrc2=size=480x200:rate=24 -f lavfi -i anullsrc=r=48000:cl=stereo \
    -t 30 -c:v libx264 -preset ultrafast -g 48 -sc_threshold 0 -c:a aac intact.mkv || exit 1
  ffprobe -v error -show_packets -show_entries packet=pts_time,pos,size -select_streams v -of json intact.mkv |
    python3 -c 'import json, pathlib as p, sys
data = bytearray(p.Path("intact.mkv").read_bytes())
packets = json.load(sys.stdin)["packets"]
cut = next(int(x["pos"]) for x in packets if float(x["pts_time"]) >= 21)
p.Path("cut.mkv").write_bytes(data[:cut+128])
for x in packets:
    t = float(x["pts_time"])
    if t < 3 or 8 <= t < 15 or t >= 26:
        pos, n = int(x["pos"]), int(x["size"])
        data[pos+4:pos+4+n] = bytes(n)
p.Path("gaps.mkv").write_bytes(data)'
  exit $?
fi
# `say -o` writes a file; nothing is played.
say -v Anna -f ${0:A:h}/de.txt -o de.aiff && ffmpeg -loglevel error -y -f lavfi -i testsrc2=size=640x360:rate=24 -i de.aiff -shortest -c:v libx264 -pix_fmt yuv420p -c:a aac deutsch.mp4 && echo $RUN/media/deutsch.mp4
