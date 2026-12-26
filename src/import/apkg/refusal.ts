/** A file Ripple can't read, with a message for the person. Anything else thrown is a bug. */
export class ApkgRefusal extends Error {
  name = 'ApkgRefusal';
}
