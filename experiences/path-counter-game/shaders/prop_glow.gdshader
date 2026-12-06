// Gold highlight drawn on top of a counter prop that needs a tap right now.
shader_type spatial;
render_mode unshaded, blend_add, depth_draw_never, cull_back;

uniform vec4 glow_color : source_color = vec4(1.0, 0.76, 0.28, 1.0);
uniform float strength = 1.0;

void fragment() {
	float fres = pow(1.0 - clamp(dot(NORMAL, VIEW), 0.0, 1.0), 1.6);
	float pulse = 0.6 + 0.4 * sin(TIME * 5.0);
	ALBEDO = glow_color.rgb * (0.16 + fres * 1.3) * pulse * strength;
}
