extends Node
## Every sound in the game is synthesized here into AudioStreamWAV. No audio files.

const RATE := 22050

var muted := false
var cache: Dictionary = {}
var players: Array = []
var next_player := 0


func _ready() -> void:
	for i in 8:
		var p := AudioStreamPlayer.new()
		p.volume_db = -6.0
		add_child(p)
		players.append(p)


func play(name_: String, pitch := 1.0) -> void:
	if muted:
		return
	var key := "%s_%.2f" % [name_, pitch]
	if not cache.has(key):
		cache[key] = _make(name_, pitch)
	if cache[key] == null:
		return
	var p: AudioStreamPlayer = players[next_player]
	next_player = (next_player + 1) % players.size()
	p.stream = cache[key]
	p.play()


func _make(name_: String, pitch: float) -> AudioStreamWAV:
	match name_:
		"chime": return _chime()
		"blip": return _blip(pitch)
		"tap": return _tap()
		"encode_ok": return _encode_ok()
		"encode_hum": return _encode_hum()
		"receipt": return _receipt()
		"cash": return _cash()
		"radio": return _radio()
		"penalty": return _penalty()
		"good": return _good()
		"promote": return _promote()
		"whoosh": return _whoosh()
		"bell": return _desk_bell()
		"combo": return _combo(pitch)
	return null


# ------------------------------------------------------------------ helpers

func _wav(samples: PackedFloat32Array) -> AudioStreamWAV:
	var data := PackedByteArray()
	data.resize(samples.size() * 2)
	for i in samples.size():
		var v := int(clampf(samples[i], -1.0, 1.0) * 32000.0)
		data.encode_s16(i * 2, v)
	var w := AudioStreamWAV.new()
	w.format = AudioStreamWAV.FORMAT_16_BITS
	w.mix_rate = RATE
	w.stereo = false
	w.data = data
	return w


func _buf(sec: float) -> PackedFloat32Array:
	var b := PackedFloat32Array()
	b.resize(int(sec * RATE))
	return b


func _add_tone(b: PackedFloat32Array, start: float, dur: float, freq: float, amp: float, decay := 6.0, kind := "sine", attack := 0.004) -> void:
	var s0 := int(start * RATE)
	var n := int(dur * RATE)
	for i in n:
		var idx := s0 + i
		if idx >= b.size():
			break
		var tt := float(i) / RATE
		var env := minf(1.0, tt / attack) * exp(-tt * decay)
		var ph := TAU * freq * tt
		var v := 0.0
		match kind:
			"square": v = 1.0 if sin(ph) >= 0.0 else -1.0
			"tri": v = asin(sin(ph)) * 0.6366
			"bell": v = sin(ph) + 0.45 * sin(ph * 2.76) * exp(-tt * 4.0) + 0.25 * sin(ph * 5.4) * exp(-tt * 9.0)
			_: v = sin(ph)
		b[idx] += v * amp * env


func _add_noise(b: PackedFloat32Array, start: float, dur: float, amp: float, decay := 8.0, smooth := 0.0, seed_ := 1) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = seed_
	var s0 := int(start * RATE)
	var n := int(dur * RATE)
	var last := 0.0
	for i in n:
		var idx := s0 + i
		if idx >= b.size():
			break
		var tt := float(i) / RATE
		var r := rng.randf_range(-1.0, 1.0)
		last = lerpf(r, last, smooth)
		b[idx] += last * amp * exp(-tt * decay)


# ------------------------------------------------------------------ sounds

func _chime() -> AudioStreamWAV:
	var b := _buf(1.3)
	_add_tone(b, 0.0, 1.3, 1318.5, 0.32, 3.2, "bell")
	_add_tone(b, 0.16, 1.1, 1046.5, 0.3, 3.0, "bell")
	return _wav(b)


func _blip(pitch: float) -> AudioStreamWAV:
	var b := _buf(0.06)
	_add_tone(b, 0.0, 0.06, 520.0 * pitch, 0.22, 40.0, "tri", 0.002)
	_add_tone(b, 0.0, 0.06, 1040.0 * pitch, 0.05, 50.0, "sine", 0.002)
	return _wav(b)


func _tap() -> AudioStreamWAV:
	var b := _buf(0.08)
	_add_tone(b, 0.0, 0.08, 880.0, 0.25, 45.0, "sine", 0.001)
	_add_noise(b, 0.0, 0.02, 0.12, 120.0, 0.3, 3)
	return _wav(b)


func _encode_hum() -> AudioStreamWAV:
	var b := _buf(0.35)
	for i in b.size():
		var tt := float(i) / RATE
		b[i] = sin(TAU * 220.0 * tt + sin(TAU * 30.0 * tt) * 2.0) * 0.08
	return _wav(b)


func _encode_ok() -> AudioStreamWAV:
	var b := _buf(0.32)
	_add_tone(b, 0.0, 0.1, 1760.0, 0.25, 8.0, "square", 0.002)
	_add_tone(b, 0.13, 0.16, 2093.0, 0.25, 8.0, "square", 0.002)
	for i in b.size():
		b[i] *= 0.6
	return _wav(b)


func _receipt() -> AudioStreamWAV:
	var b := _buf(0.7)
	var rng := RandomNumberGenerator.new()
	rng.seed = 9
	for i in b.size():
		var tt := float(i) / RATE
		var grit := 0.5 + 0.5 * sin(TAU * 38.0 * tt)
		var env := minf(1.0, tt / 0.03) * (1.0 - smoothstep(0.45, 0.7, tt))
		b[i] = rng.randf_range(-1, 1) * 0.22 * grit * env
	_add_noise(b, 0.52, 0.12, 0.45, 20.0, 0.0, 11)
	return _wav(b)


func _cash() -> AudioStreamWAV:
	var b := _buf(0.8)
	var freqs := [2637.0, 3136.0, 3520.0, 2793.0]
	for i in freqs.size():
		_add_tone(b, i * 0.06, 0.6, freqs[i], 0.14, 7.0, "bell", 0.001)
	_add_noise(b, 0.0, 0.08, 0.15, 40.0, 0.0, 5)
	return _wav(b)


func _radio() -> AudioStreamWAV:
	var b := _buf(0.45)
	var rng := RandomNumberGenerator.new()
	rng.seed = 21
	var last := 0.0
	for i in b.size():
		var tt := float(i) / RATE
		var r := rng.randf_range(-1, 1)
		var hp := r - last
		last = r
		var gate := 1.0 if (int(tt * 60.0) % 3) != 0 else 0.4
		b[i] = hp * 0.2 * gate * (1.0 - smoothstep(0.32, 0.45, tt))
	_add_tone(b, 0.38, 0.07, 1200.0, 0.2, 20.0, "square")
	return _wav(b)


func _penalty() -> AudioStreamWAV:
	var b := _buf(0.6)
	_add_tone(b, 0.0, 0.25, 155.0, 0.28, 3.0, "square")
	_add_tone(b, 0.0, 0.25, 160.0, 0.2, 3.0, "square")
	_add_tone(b, 0.27, 0.33, 116.0, 0.28, 4.0, "square")
	_add_tone(b, 0.27, 0.33, 120.0, 0.2, 4.0, "square")
	for i in b.size():
		b[i] *= 0.7
	return _wav(b)


func _good() -> AudioStreamWAV:
	var b := _buf(0.9)
	var notes := [523.25, 659.25, 783.99, 1046.5]
	for i in notes.size():
		_add_tone(b, i * 0.07, 0.7, notes[i], 0.18, 4.5, "bell")
	return _wav(b)


func _promote() -> AudioStreamWAV:
	var b := _buf(2.2)
	var seq := [[0.0, 523.25], [0.14, 659.25], [0.28, 783.99], [0.46, 1046.5], [0.8, 783.99], [0.94, 1046.5]]
	for s in seq:
		_add_tone(b, s[0], 0.5, s[1], 0.16, 3.5, "square", 0.01)
		_add_tone(b, s[0], 0.5, s[1] * 0.5, 0.12, 3.5, "tri", 0.01)
	for f in [523.25, 659.25, 783.99, 1046.5]:
		_add_tone(b, 1.1, 1.1, f, 0.12, 2.0, "bell", 0.02)
	return _wav(b)


func _whoosh() -> AudioStreamWAV:
	var b := _buf(0.35)
	var rng := RandomNumberGenerator.new()
	rng.seed = 4
	var last := 0.0
	for i in b.size():
		var tt := float(i) / RATE
		last = lerpf(rng.randf_range(-1, 1), last, 0.85)
		b[i] = last * 0.5 * sin(PI * tt / 0.35)
	return _wav(b)


func _desk_bell() -> AudioStreamWAV:
	var b := _buf(1.1)
	_add_tone(b, 0.0, 1.05, 1760.0, 0.28, 3.6, "bell", 0.001)
	_add_tone(b, 0.0, 0.65, 3520.0, 0.12, 6.2, "sine", 0.001)
	_add_noise(b, 0.0, 0.015, 0.16, 160.0, 0.1, 31)
	return _wav(b)


func _combo(pitch: float) -> AudioStreamWAV:
	var b := _buf(0.65)
	var base := 587.33 * clampf(pitch, 0.9, 1.5)
	_add_tone(b, 0.0, 0.25, base, 0.22, 7.0, "bell", 0.002)
	_add_tone(b, 0.08, 0.32, base * 1.25, 0.24, 6.0, "bell", 0.002)
	_add_tone(b, 0.16, 0.45, base * 1.5, 0.26, 4.5, "bell", 0.002)
	return _wav(b)
