type CaseIdentity = {caseId: string};
export type LinkAttempt = {expectedCaseId?: string};
const status = (error: unknown) => (error as {status?: number} | null)?.status;

export async function openSponsoredCase<T extends CaseIdentity>(
  code: string | null,
  read: () => Promise<T>,
  exchange: (code: string) => Promise<CaseIdentity>,
  attempt: LinkAttempt | null,
  remember: (attempt: LinkAttempt) => void,
): Promise<{gate: 'ready'; value: T} | {gate: 'ended' | 'link' | 'unavailable'}> {
  let existing: T | undefined;
  if (!code || attempt) {
    try {
      existing = await read();
    } catch (error) {
      if (status(error) !== 401) return {gate: 'unavailable'};
    }
  }

  if (!code) return existing ? {gate: 'ready', value: existing} : {gate: 'ended'};
  if (attempt?.expectedCaseId) return existing?.caseId === attempt.expectedCaseId ? {gate: 'ready', value: existing} : {gate: 'unavailable'};
  if (attempt && existing) {
    // A different session is live. Its identity cannot be attributed to this
    // link after an ambiguous response, especially across browser tabs.
    return {gate: 'unavailable'};
  }
  remember({});
  let expected: CaseIdentity;
  try {
    expected = await exchange(code);
    remember({expectedCaseId: expected.caseId});
  } catch (error) {
    return {gate: status(error) === 404 ? 'link' : 'unavailable'};
  }
  try {
    const value = await read();
    return value.caseId === expected.caseId ? {gate: 'ready', value} : {gate: 'unavailable'};
  } catch {
    return {gate: 'unavailable'};
  }
}
