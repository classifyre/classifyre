/** Nothing can be kept there; says why, in words for the person choosing. */
export class StorageProblem extends Error {}

/** A result that is not what was announced, or that its storage cannot take. */
export class UploadRefused extends Error {}
