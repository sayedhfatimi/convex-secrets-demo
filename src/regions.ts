import activitySource from "../convex/activity.ts?raw";
import admitSource from "../convex/admit.ts?raw";
import authSource from "../convex/auth.ts?raw";
import checkSource from "../convex/check.ts?raw";
import configSource from "../convex/convex.config.ts?raw";
import cronsSource from "../convex/crons.ts?raw";
import errorsSource from "../convex/errors.ts?raw";
import guardSource from "../convex/guard.ts?raw";
import limitsSource from "../convex/limits.ts?raw";
import releaseSource from "../convex/release.ts?raw";
import retentionSource from "../convex/retention.ts?raw";
import rotateSource from "../convex/rotate.ts?raw";
import secretsSource from "../convex/secrets.ts?raw";
import storedSource from "../convex/stored.ts?raw";
import useSource from "../convex/use.ts?raw";

export type Region = { file: string; source: string; region: string };

/** The code the page shows: excerpts of the real files the deployment runs. */
export const REGIONS: Region[] = [
  { file: "convex/auth.ts", source: authSource, region: "signup" },
  { file: "convex/guard.ts", source: guardSource, region: "signed-in" },
  { file: "convex/guard.ts", source: guardSource, region: "require-person" },
  { file: "convex/limits.ts", source: limitsSource, region: "limits" },
  { file: "convex/secrets.ts", source: secretsSource, region: "keyring" },
  { file: "convex/convex.config.ts", source: configSource, region: "mount" },
  { file: "convex/secrets.ts", source: secretsSource, region: "put" },
  { file: "convex/secrets.ts", source: secretsSource, region: "list" },
  { file: "convex/secrets.ts", source: secretsSource, region: "delete" },
  { file: "convex/errors.ts", source: errorsSource, region: "surface" },
  { file: "convex/use.ts", source: useSource, region: "use" },
  { file: "convex/stored.ts", source: storedSource, region: "stored" },
  { file: "convex/rotate.ts", source: rotateSource, region: "rotate" },
  { file: "convex/admit.ts", source: admitSource, region: "admit" },
  { file: "convex/rotate.ts", source: rotateSource, region: "kek" },
  { file: "convex/release.ts", source: releaseSource, region: "release" },
  { file: "convex/check.ts", source: checkSource, region: "check" },
  { file: "convex/activity.ts", source: activitySource, region: "activity" },
  {
    file: "convex/retention.ts",
    source: retentionSource,
    region: "retention",
  },
  { file: "convex/crons.ts", source: cronsSource, region: "crons" },
];

/** The regions each section of the page shows, in order, by section id. */
export const SHOWN = {
  signin: ["signup", "signed-in", "require-person", "limits"],
  secrets: ["keyring", "mount", "put", "list", "delete", "surface"],
  use: ["use"],
  stored: ["stored"],
  rotate: ["rotate", "admit", "kek"],
  release: ["release"],
  check: ["check"],
  activity: ["activity", "retention", "crons"],
} as const satisfies Record<string, readonly string[]>;

/** The entries for the named regions, in the order given. */
export const regionsNamed = (...names: readonly string[]): Region[] =>
  names.map((name) => {
    const found = REGIONS.find((r) => r.region === name);
    if (!found) throw new Error(`region ${name} not found`);
    return found;
  });

/** The entries a section shows. */
export const shownIn = (section: keyof typeof SHOWN): Region[] =>
  regionsNamed(...SHOWN[section]);
