// Jelly body: wrap diffuse, warm fresnel rim, soft gloss, breathing squash and stretch.
shader_type spatial;
render_mode cull_back, depth_draw_opaque;

uniform vec4 albedo : source_color = vec4(1.0, 0.85, 0.75, 1.0);
uniform vec4 rim_color : source_color = vec4(1.0, 0.86, 0.7, 1.0);
uniform float rim_power = 2.4;
uniform float rim_strength = 0.42;
uniform float wrap = 0.5;
uniform float gloss = 0.5;
uniform float gloss_size = 42.0;
uniform vec4 shadow_tint : source_color = vec4(0.82, 0.62, 0.66, 1.0);
uniform vec4 emission_color : source_color = vec4(0.0, 0.0, 0.0, 1.0);
// breathing (characters only; props keep 0)
uniform float wobble_amp = 0.0;
uniform float wobble_speed = 2.2;
uniform float wobble_phase = 0.0;
uniform vec3 part_offset = vec3(0.0);

void vertex() {
	if (wobble_amp > 0.0) {
		float s = sin(TIME * wobble_speed + wobble_phase) * wobble_amp;
		vec3 p = VERTEX + part_offset;
		VERTEX.y += p.y * s;
		VERTEX.xz += p.xz * (-0.5 * s);
		VERTEX += NORMAL * sin(TIME * wobble_speed * 2.3 + p.y * 9.0 + wobble_phase) * wobble_amp * 0.05;
	}
}

void fragment() {
	ALBEDO = albedo.rgb;
	ROUGHNESS = 0.35;
	SPECULAR = 0.0;
	float fres = pow(1.0 - clamp(dot(NORMAL, VIEW), 0.0, 1.0), rim_power);
	EMISSION = rim_color.rgb * fres * rim_strength + emission_color.rgb + albedo.rgb * 0.06;
}

void light() {
	float ndl = dot(NORMAL, LIGHT);
	float w = clamp((ndl + wrap) / (1.0 + wrap), 0.0, 1.0);
	vec3 tint = mix(shadow_tint.rgb, vec3(1.0), smoothstep(0.0, 0.6, w));
	DIFFUSE_LIGHT += w * tint * ATTENUATION * LIGHT_COLOR / PI;
	vec3 h = normalize(VIEW + LIGHT);
	float spec = pow(max(dot(NORMAL, h), 0.0), gloss_size) * gloss;
	SPECULAR_LIGHT += spec * ATTENUATION * LIGHT_COLOR * 0.35;
}
