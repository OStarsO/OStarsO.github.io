#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""为抽卡动画生成可听的合成音床（纯 Python，无第三方依赖）。

背景：assets/gacha-*.mp4 的原始音轨只有 31~47Hz 低频轰鸣（峰值约 -29dBFS），
笔记本/投影喇叭放不出来，听起来就是"没有声音"。本脚本按档位合成配乐床
（铺底和弦 + 高八度层 + 上升气流 + 冲击点 + 琶音），峰值归一化到 -3dBFS。

用法：
    python tools/make_gacha_audio.py normal 14.976 bed-normal.wav
    ffmpeg -y -i assets/gacha-normal.mp4 -i bed-normal.wav \\
           -map 0:v:0 -map 1:a:0 -c:v copy -c:a aac -b:a 160k -shortest \\
           -movflags +faststart assets/gacha-normal.new.mp4
校验：视频流码率不变、音频峰值约 -3dBFS、moov 前置（faststart）。
"""
import sys, math, random, wave, struct

SR = 48000

TIERS = {
    # 根音与和弦（Hz）：低频只保留 70Hz 以上，笔记本喇叭也能出声
    'normal': dict(chord=[110.0, 164.81, 220.0, 261.63], pad=0.30, riser=0.30, impact=0.0, arp=0.10, arp_from=0.35),
    'special': dict(chord=[87.31, 130.81, 174.61, 220.0], pad=0.34, riser=0.38, impact=0.45, arp=0.14, arp_from=0.32),
    'legend': dict(chord=[73.42, 110.0, 146.83, 185.0, 293.66], pad=0.38, riser=0.46, impact=0.60, arp=0.17, arp_from=0.28),
}


def gen(tier, dur, path):
    cfg = TIERS[tier]
    n = int(SR * dur)
    left = [0.0] * n
    right = [0.0] * n
    rnd = random.Random(20261130)

    # 1) 铺底和弦：慢起音、轻微失谐、慢速颤音
    for idx, f in enumerate(cfg['chord']):
        amp = cfg['pad'] / (1.0 + idx * 0.35)
        det = 1.0 + (0.0022 if idx % 2 == 0 else -0.0022)
        phase = rnd.random() * math.tau
        lfo_f = 0.13 + idx * 0.017
        for i in range(n):
            t = i / SR
            env = min(1.0, t / 1.1) * min(1.0, max(0.0, (dur - t) / 1.4))
            trem = 0.82 + 0.18 * math.sin(math.tau * lfo_f * t + phase)
            v = math.sin(math.tau * f * t) * 0.62 + math.sin(math.tau * f * det * t + 0.7) * 0.38
            # 高八度层：抬到 200-500Hz，笔记本/投影小喇叭才推得动
            v_hi = math.sin(math.tau * (f * 2.0) * t + 0.4) * 0.55 + math.sin(math.tau * (f * 2.0) * det * t) * 0.2
            s = (v + v_hi) * env * trem * amp
            left[i] += s * (1.0 - 0.12 * idx / 5.0)
            right[i] += s * (1.0 - 0.12 * (len(cfg['chord']) - idx) / 5.0)

    # 2) 上升气流：噪声 + 单极点低通，截至频率随时间抬高
    lp_l = lp_r = 0.0
    for i in range(n):
        t = i / SR
        prog = min(1.0, t / max(0.4, dur * 0.62))
        cut = 0.02 + 0.55 * prog * prog
        nz_l = rnd.uniform(-1, 1)
        nz_r = rnd.uniform(-1, 1)
        lp_l += (nz_l - lp_l) * cut
        lp_r += (nz_r - lp_r) * cut
        env = (t / dur) ** 1.6 * min(1.0, (dur - t) / 0.5)
        g = cfg['riser'] * 0.55
        left[i] += lp_l * env * g
        right[i] += lp_r * env * g
        # 同步的上升正弦扫频，给一点明确的音高感
        f0 = 220.0 * (2.0 ** (1.6 * prog))
        left[i] += math.sin(math.tau * f0 * t) * env * cfg['riser'] * 0.10
        right[i] += math.sin(math.tau * f0 * 1.003 * t) * env * cfg['riser'] * 0.10

    # 3) 冲击点（特殊/传说）：低频砰 + 短噪声爆
    if cfg['impact'] > 0:
        at = dur * 0.62
        start = int(at * SR)
        end = min(n, start + int(1.8 * SR))
        for i in range(start, end):
            t = (i - start) / SR
            env = math.exp(-t * 3.4)
            thump = math.sin(math.tau * 82.0 * t * (1.0 - 0.25 * min(1.0, t))) * env * cfg['impact']
            burst = rnd.uniform(-1, 1) * math.exp(-t * 26.0) * cfg['impact'] * 0.35
            left[i] += thump + burst
            right[i] += thump * 0.96 + burst * 0.9

    # 4) 琶音：五声音阶，越到后面越密，作为"出货前"的期待感
    scale = [0, 2, 4, 7, 9, 12, 14, 16]
    root = cfg['chord'][0] * 4
    t = dur * cfg['arp_from']
    k = 0
    while t < dur - 0.35:
        f = root * (2.0 ** (scale[k % len(scale)] / 12.0))
        amp = cfg['arp'] * (0.55 + 0.45 * ((t / dur)))
        ln = int(0.5 * SR)
        s0 = int(t * SR)
        pan = 0.5 + 0.35 * math.sin(k * 1.7)
        for i in range(s0, min(n, s0 + ln)):
            tt = (i - s0) / SR
            v = math.sin(math.tau * f * tt) * math.exp(-tt * 7.5) * amp
            left[i] += v * (1.0 - pan * 0.5)
            right[i] += v * (0.5 + pan * 0.5)
        k += 1
        t += 0.34 if (t < dur * 0.7) else 0.22

    # 5) 母带：尾部淡出 + 软限幅 + 归一到 -3dBFS
    peak = 0.0
    for i in range(n):
        t = i / SR
        fade = 1.0 if t < dur - 1.0 else max(0.0, (dur - t) / 1.0)
        left[i] = math.tanh(left[i] * 1.15) * fade
        right[i] = math.tanh(right[i] * 1.15) * fade
        peak = max(peak, abs(left[i]), abs(right[i]))
    gain = (10 ** (-3.0 / 20.0)) / (peak or 1.0)

    frames = bytearray()
    for i in range(n):
        l = int(max(-1.0, min(1.0, left[i] * gain)) * 32767)
        r = int(max(-1.0, min(1.0, right[i] * gain)) * 32767)
        frames += struct.pack('<hh', l, r)

    with wave.open(path, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(bytes(frames))
    print('wrote %s  %.2fs  peak=%.1f dBFS' % (path, dur, 20 * math.log10(gain * peak + 1e-12)))


if __name__ == '__main__':
    gen(sys.argv[1], float(sys.argv[2]), sys.argv[3])
