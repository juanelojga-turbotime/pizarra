// One wrapper per call (whiteboard-frontend.md, section 5). Only this module calls the SDK.
// It turns every failure into one shape, ApiError {code, detail, http}.
// No DOM here: tests drive it under node with a fake SDK and fake timers.

export const TIMEOUT_MS = 35000;

export class ApiError extends Error {
  constructor(code, detail, http) {
    super(detail || code);
    this.code = code;
    this.detail = detail || '';
    this.http = http;
  }
}

// The HTTP status of an error the SDK threw, if it says one.
export function statusOf(err) {
  if (!err) return null;
  for (const key of ['status', 'statusCode', 'httpStatus']) {
    if (Number.isInteger(err[key])) return err[key];
  }
  if (err.response && Number.isInteger(err.response.status)) return err.response.status;
  const match = /\b([45]\d\d)\b/.exec(String(err.message || ''));
  return match ? Number(match[1]) : null;
}

// Map a thrown SDK error (or our timeout) to an ApiError, as frontend section 5's table says.
export function fromThrown(err) {
  if (err instanceof ApiError) return err;
  const http = statusOf(err);
  const detail = String((err && err.message) || err || '').slice(0, 300);
  if (http === 410) return new ApiError('share_ended', detail, http);
  // No Pana session: the SDK already fetched a fresh token and retried once, so
  // the trick was opened outside Pana. Trying again cannot help.
  if (http === 401) return new ApiError('no_session', detail, http);
  if (http === 413) return new ApiError('too_large', detail, http);
  if (http === 400 || http === 404) return new ApiError('bad_request', detail, http);
  if (http === 504) return new ApiError('offline', detail, http);
  // fetch rejects with a TypeError when the network fails; any other error with
  // no status is a bug or an SDK error, not "the host is unreachable".
  if (http === null) return new ApiError(err instanceof TypeError ? 'offline' : 'server_error', detail, http);
  if (http >= 500) return new ApiError('server_error', detail, http);
  return new ApiError('bad_request', detail, http);
}

export function makeApi(trick, { setTimer = setTimeout, clearTimer = clearTimeout, log = console } = {}) {
  async function call(kind, name, input) {
    if (!trick) throw new ApiError('offline', 'The trick SDK did not load.', null);
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimer(() => reject(new ApiError('offline', `No answer in ${TIMEOUT_MS / 1000} s.`, null)), TIMEOUT_MS);
    });
    try {
      const request = kind === 'query' ? trick.query(name, input) : trick.sendEvent(name, input);
      const reply = await Promise.race([request, timeout]);
      if (!reply || typeof reply !== 'object') {
        throw new ApiError('server_error', 'The reply is not an object.', 200);
      }
      if (reply.ok === false) {
        if (reply.detail) log.info?.(`whiteboard: ${name}: ${reply.error}: ${reply.detail}`);
        throw new ApiError(reply.error || 'internal', reply.detail || '', 200);
      }
      return reply;
    } catch (err) {
      const e = fromThrown(err);
      if (e.code === 'bad_request') log.error?.(`whiteboard: ${name}: ${e.detail}`);
      throw e;
    } finally {
      clearTimer(timer);
    }
  }

  // Query parameters always travel as strings (the manifest declares them so).
  const str = (v) => (v === null || v === undefined ? '' : String(v));

  return {
    overview: () => call('query', 'overview', {}),
    probe: () => call('query', 'probe', {}),
    probeEcho: (text) => call('event', 'probe_echo', { text }),

    listBoards: () => call('query', 'list_boards', {}),
    getBoard: (boardId, cursor = '') => call('query', 'get_board', { board_id: str(boardId), cursor: str(cursor) }),
    // For Panas (SKILL.md); the GUI does not use it, but every call has a wrapper.
    readBoardText: (boardId) => call('query', 'read_board_text', { board_id: str(boardId) }),
    listMembers: (boardId) => call('query', 'list_members', { board_id: str(boardId) }),
    listPeople: () => call('query', 'list_people', {}),
    readCircle: () => call('query', 'read_circle', {}),
    // group_id empty: "No group" (step 17). Any Group may be picked.
    createBoard: (name, groupId = '') => call('event', 'create_board', { name, group_id: str(groupId) }),
    renameBoard: (boardId, name) => call('event', 'rename_board', { board_id: boardId, name }),
    // The copy has "No group" (step 17): no group_id is sent.
    duplicateBoard: (boardId, name) => call('event', 'duplicate_board', { board_id: boardId, name }),
    // The board's Group and the Role it gives the Group (step 17). groupId empty:
    // "No group". A Group always gets "can edit", so groupRole is left empty.
    setBoardGroup: (boardId, groupId, groupRole = '') =>
      call('event', 'set_board_group', { board_id: boardId, group_id: str(groupId), group_role: str(groupRole) }),
    deleteBoard: (boardId) => call('event', 'delete_board', { board_id: boardId }),
    restoreBoard: (boardId) => call('event', 'restore_board', { board_id: boardId }),
    listTrash: () => call('query', 'list_trash', {}),
    // Board card thumbnails (issue #117). image: base64 WebP or JPEG, or '' to clear.
    getThumbnails: (boardIds) => call('query', 'get_thumbnails', { board_ids: [].concat(boardIds).join(',') }),
    saveThumbnail: (boardId, boardVersion, image) =>
      call('event', 'save_thumbnail', { board_id: boardId, board_version: boardVersion, image }),
    // The Host only; the weekly routine on the host's Pana calls it, the screen never does.
    housekeeping: () => call('event', 'housekeeping', {}),
    setAdminName: (displayName) => call('event', 'set_admin_name', { display_name: displayName }),
    setMyName: (displayName) => call('event', 'set_my_name', { display_name: displayName }),
    getLanguage: () => call('query', 'get_language', {}),
    getOnboarding: () => call('query', 'get_onboarding', {}),
    seenOnboarding: () => call('event', 'seen_onboarding', {}),
    setLanguage: (lang) => call('event', 'set_language', { lang: str(lang) }),
    // People are named by their Whiteboard person id. The email travels only in
    // add_person, from the Circle to the handler: nobody types it.
    setMember: (boardId, personId, role) => call('event', 'set_member', { board_id: boardId, person_id: personId, role }),
    // A Circle person named by the opaque key list_people gave: joins People and the board at once.
    addCircleMember: (boardId, circleKey, role) =>
      call('event', 'add_circle_member', { board_id: boardId, circle_key: circleKey, role }),
    removeMember: (boardId, personId) => call('event', 'remove_member', { board_id: boardId, person_id: personId }),
    addPerson: (email, displayName) => call('event', 'add_person', { email, display_name: displayName }),
    // `manager` is ignored by the back end since 0.14.0, but every event field is required.
    setPerson: (personId, displayName) =>
      call('event', 'set_person', { person_id: personId, display_name: displayName, manager: false }),
    setAdmin: (personId, admin) => call('event', 'set_admin', { person_id: personId, admin: !!admin }),
    removePerson: (personId) => call('event', 'remove_person', { person_id: personId }),
    // Groups: the Host keeps them (step 17). Anyone may list them.
    listGroups: () => call('query', 'list_groups', {}),
    createGroup: (name) => call('event', 'create_group', { name }),
    renameGroup: (groupId, name) => call('event', 'rename_group', { group_id: groupId, name }),
    deleteGroup: (groupId) => call('event', 'delete_group', { group_id: groupId }),
    // People by person id and Circle people by key (step 17); lists travel as JSON strings.
    addGroupPerson: (groupId, personIds = [], circleKeys = []) =>
      call('event', 'add_group_person', { group_id: groupId, person_ids: JSON.stringify(personIds),
        circle_keys: JSON.stringify(circleKeys) }),
    removeGroupPerson: (groupId, personId) =>
      call('event', 'remove_group_person', { group_id: groupId, person_id: personId }),

    updateTimer: (boardId, action, revision, minutes = 0) =>
      call('event', 'update_timer', { board_id: boardId, action, revision, minutes }),

    // Voting (backend section 10, "Voting"). Each answers the caller's `vote` object.
    // A person's click never sends via "pana": Panas do not vote.
    startVote: (boardId, prompt, votesEach, minutes) =>
      call('event', 'start_vote', { board_id: boardId, prompt, votes_each: votesEach, minutes }),
    endVote: (boardId) => call('event', 'end_vote', { board_id: boardId }),
    vote: (boardId, elementId, delta) => call('event', 'vote', { board_id: boardId, element_id: elementId, delta, via: '' }),
    clearVoteResults: (boardId) => call('event', 'clear_vote_results', { board_id: boardId }),
    // Past votes (#216): every ended round of the board, totals only.
    listVotes: (boardId) => call('query', 'list_votes', { board_id: boardId }),
    showVoteResults: (boardId, roundId) => call('event', 'show_vote_results', { board_id: boardId, round_id: roundId }),

    // The sync loop (section 7). changes and presence travel as JSON strings;
    // since_version is a string in the query and an integer in the event.
    pull: (boardId, sinceVersion, presence) =>
      call('query', 'pull', { board_id: str(boardId), since_version: str(sinceVersion), presence: JSON.stringify(presence) }),
    sync: (boardId, sinceVersion, changesJson, presence) =>
      call('event', 'sync', { board_id: boardId, since_version: sinceVersion, changes: changesJson, presence: JSON.stringify(presence) }),
  };
}
