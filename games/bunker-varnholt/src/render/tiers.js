// What each quality level draws, and a safe first guess for the device.
export const TIERS = {
  high: { id: 'high', name: 'High', surf: 1024, relief: true, lamps: 6, shadow: 1024, post: true, msaa: 4, bloom: 5, scale: 2, particles: 1400, decals: 160, corpses: 9, debris: 110, dust: 420 },
  medium: { id: 'medium', name: 'Medium', surf: 512, relief: true, lamps: 3, shadow: 512, post: true, msaa: 0, bloom: 4, scale: 1.5, particles: 700, decals: 80, corpses: 5, debris: 60, dust: 220 },
  low: { id: 'low', name: 'Low', surf: 256, relief: false, lamps: 0, shadow: 0, post: false, msaa: 0, bloom: 0, scale: 1, particles: 260, decals: 32, corpses: 2, debris: 24, dust: 70 },
};
export const ORDER = ['low', 'medium', 'high'];

// Only graphics chips known to be fast start above Low. Everything else, including
// browsers that hide or fake the name, starts at Low and earns its way up.
export function guessTier(gl) {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String((info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || 'unknown');
  const gpu = name.toLowerCase();
  const phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900;
  const cores = navigator.hardwareConcurrency || 4;
  let tier = 'low';
  let top = 'high';
  if (/swiftshader|llvmpipe|software|basic render/.test(gpu)) top = 'low';
  else if ((navigator.deviceMemory || 8) <= 2 || cores <= 2 || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 4096) top = 'low';
  // Measured on a UHD 620 at 1896x988: Low holds 60 fps, Medium falls to 33 with stutters.
  else if (/intel.*\bu?hd graphics/.test(gpu)) top = 'low';
  else if (phone) tier = /adreno \(tm\) (6[4-9]|7|8)\d|apple gpu|immortalis|mali-g(7[7-9]|[67]1\d)/.test(gpu) ? 'medium' : 'low';
  else if (/nvidia|geforce|\brtx\b|\bgtx\b|radeon (rx|pro)|apple m\d/.test(gpu)) tier = 'high';
  return { tier, top, name };
}
