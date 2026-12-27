// What each quality level draws, and a safe first guess for the device.
//   env     size of the live HDR picture of the room that surfaces reflect
//   mirror  resolution of the reflections in wet floors, as a share of the screen
//   air     steps through the mist for light beams; also turns on contact shadows
//   blur    motion blur when the view turns
//   litter  share of the small stones, shards and cases on the floors
export const TIERS = {
  ultra: { id: 'ultra', name: 'Ultra', surf: 1024, relief: true, lamps: 6, env: 128, mirror: 0.5, air: 14, blur: true, shadow: 2048, post: true, msaa: 4, bloom: 6, scale: 1.5, particles: 1400, decals: 160, corpses: 9, debris: 110, dust: 420, litter: 1 },
  high: { id: 'high', name: 'High', surf: 1024, relief: true, lamps: 6, env: 64, mirror: 0, air: 8, blur: true, shadow: 1024, post: true, msaa: 4, bloom: 5, scale: 1.5, particles: 1400, decals: 160, corpses: 9, debris: 110, dust: 420, litter: 0.6 },
  medium: { id: 'medium', name: 'Medium', surf: 512, relief: true, lamps: 3, env: 0, mirror: 0, air: 0, blur: false, shadow: 512, post: true, msaa: 0, bloom: 4, scale: 1.5, particles: 700, decals: 80, corpses: 5, debris: 60, dust: 220, litter: 0.3 },
  low: { id: 'low', name: 'Low', surf: 256, relief: false, lamps: 0, env: 0, mirror: 0, air: 0, blur: false, shadow: 0, post: false, msaa: 0, bloom: 0, scale: 1, particles: 260, decals: 32, corpses: 2, debris: 24, dust: 70, litter: 0 },
};
export const ORDER = ['low', 'medium', 'high', 'ultra'];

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
  else if (/\brtx\b|radeon rx [679]\d{3}|apple m([4-9]|\d\d)/.test(gpu)) tier = top = 'ultra';
  else if (/nvidia|geforce|\bgtx\b|radeon (rx|pro)|apple m\d/.test(gpu)) { tier = 'high'; top = 'ultra'; }
  return { tier, top, name };
}
