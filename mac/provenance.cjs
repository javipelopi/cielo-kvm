"use strict";
// Use the same offline verifier in the packaged client and before publishing.
// The root is vendored from sigstore/root-signing, targets/trusted_root.json.
const {Verifier, toTrustMaterial, toSignedEntity} = require("@sigstore/verify");
const {bundleFromJSON} = require("@sigstore/bundle");
const {TrustedRoot} = require("@sigstore/protobuf-specs");

const workflow = "https://github.com/javipelopi/cielo-kvm/.github/workflows/release.yml@refs/heads/main";
const repoID = Buffer.from("1516486598");
const verifier = new Verifier(toTrustMaterial(TrustedRoot.fromJSON(require("./trusted_root.json"))));

function verifyProvenance(proof, name, digest) {
  const bundle = bundleFromJSON(proof);
  if (bundle.content.$case !== "dsseEnvelope") throw Error("Expected a signed attestation");
  const signer = verifier.verify(toSignedEntity(bundle), {
    extensions: {issuer: "https://token.actions.githubusercontent.com"},
    // Fulcio sourceRepositoryIdentifier is a DER-encoded UTF8String.
    oids: [{oid: {id: [1, 3, 6, 1, 4, 1, 57264, 1, 15]},
      value: Buffer.concat([Buffer.from([0x0c, repoID.length]), repoID])}],
  });
  const envelope = bundle.content.dsseEnvelope;
  if (signer.identity?.subjectAlternativeName !== workflow ||
      envelope.payloadType !== "application/vnd.in-toto+json") throw Error("Unexpected signing workflow");
  const statement = JSON.parse(Buffer.from(envelope.payload).toString("utf8"));
  const matches = statement.subject.filter(subject => subject.name === name);
  if (statement._type !== "https://in-toto.io/Statement/v1" ||
      statement.predicateType !== "https://slsa.dev/provenance/v1" ||
      matches.length !== 1 || !/^[a-f0-9]{64}$/.test(digest) ||
      matches[0].digest.sha256 !== digest) throw Error("Unsigned package");
}
module.exports = {verifyProvenance};

if (require.main === module) {
  const fs = require("node:fs");
  const proof = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
  for (const line of fs.readFileSync(process.argv[3], "utf8").trim().split("\n")) {
    const [digest, name] = line.split("  ");
    verifyProvenance(proof, name, digest);
  }
}
