import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/** Build-time only: checkout timestamps change on every deploy, Git dates do not. */
export async function getPostModifiedAt(
  file: string,
  cwd = process.cwd(),
): Promise<string | undefined> {
  try {
    const { stdout } = await execFileAsync("git", [
      "--literal-pathspecs", "log", "--follow", "--format=%cI",
      "--name-status", "--diff-filter=MR", "--", file,
    ], { cwd });
    let date: string | undefined;
    for (const line of stdout.split("\n")) {
      if (/^\d{4}-\d{2}-\d{2}T/.test(line)) {
        date = line;
      } else if (line.startsWith("M\t") || /^R\d+\t/.test(line) && !line.startsWith("R100\t")) {
        // Additions are imports/publications; R100 is a rename without content edits.
        return date;
      }
    }
    return undefined;
  } catch {
    // Allow builds from source archives without Git history.
    return undefined;
  }
}
