// Warm wood planks in world space.
shader_type spatial;

uniform vec4 wood_a : source_color = vec4(0.62, 0.42, 0.27, 1.0);
uniform vec4 wood_b : source_color = vec4(0.50, 0.32, 0.20, 1.0);
uniform float plank_w = 0.22;
uniform float plank_l = 1.6;

varying vec3 wpos;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	float row = floor(wpos.x / plank_w);
	float off = hash(vec2(row, 3.0)) * plank_l;
	float col = floor((wpos.z + off) / plank_l);
	float h = hash(vec2(row, col));
	vec3 base = mix(wood_a.rgb, wood_b.rgb, h);
	float grain = sin((wpos.z + off) * 18.0 + sin(wpos.x * 40.0 + h * 6.0) * 1.5) * 0.5 + 0.5;
	base *= 0.9 + grain * 0.12;
	float fx = fract(wpos.x / plank_w);
	float fz = fract((wpos.z + off) / plank_l);
	float seam = smoothstep(0.0, 0.03, fx) * smoothstep(1.0, 0.97, fx) * smoothstep(0.0, 0.008, fz) * smoothstep(1.0, 0.992, fz);
	ALBEDO = base * mix(0.55, 1.0, seam);
	ROUGHNESS = 0.42 + h * 0.15;
	SPECULAR = 0.4;
}
