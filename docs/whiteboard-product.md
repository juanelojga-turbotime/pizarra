# Whiteboard: what the trick will do

Status: draft for Juan, 4 Dec 2026. Collaboration, hosting, roles, voting and templates updated on 7 Dec 2026, after the FigJam design review with Camila. Access by Pana user, the People list and managers added the same day. Groups (issue #73) replaced the host-wide manager mark on 9 Dec 2026. Several admins (issue #122) and board cards (spec #109) added the same day. Updated 10 Dec 2026 for 0.15.5 (#135): people colours, each person's language and Portuguese, the More menu in the board list, and voting winners and rounds that close by themselves. People, access and roles redesigned the same day, after the second FigJam design review, replacing the issue #163 design written in earlier that day and never built: Host, Admins and Collaborators; Groups give access to the boards that pick them; no Group managers, no access requests, no handover.

This is the source of truth for what Whiteboard will do. It was first agreed with Juan in a question-by-question session on 4 Dec 2026. The same evening the MVP was cut down and the scope settled again, after the planning meeting with Ramírez's side at 2:30pm and a second question-by-question session. It replaces the old spec, the old build prompts and the old features overview, which were removed from this repo on 4 Dec 2026 so they cannot cause confusion. Section 12 says what they held and what still has to be written. How the MVP is built is in `whiteboard-tech.md`.

It is written for people: the team and Ramírez's side. It says how Whiteboard behaves for the person using it. It does not say how to build it.

## Contents

1. What Whiteboard is
2. How to read this document
3. People, access and roles
4. How it works on Pana
5. Look and feel: the Pana design system
6. MVP: every feature in detail
7. Phase 2: daily use
8. Phase 3: moving over from FigJam
9. Not planned
10. Master list: every FigJam feature and its phase
11. What we do not know yet
12. Removed documents and what is still to write
13. Sources

## 1. What Whiteboard is

Whiteboard is a collaborative whiteboard trick for Pana. It replaces our FigJam subscription for internal work and client workshops.

Its core is two things that only work together: a whiteboard that does the basics well, and real collaboration on it. What sets it apart from FigJam is Pana: your Pana can build, fill, tidy and summarise boards for you from chat, and on a schedule. That is also why the MVP has no templates: you ask your Pana for the board you need (decided 7 Dec 2026).

- A team's boards live on one company Pana, the host. Someone working alone hosts their own.
- People who have Pana join a board through the host's shared Whiteboard. They do not install anything.
- Everyone else watches a shared screen.
- It is an internal tool. There is no billing, no signup and no public link.

The aim is the full range of what FigJam does, reached in phases. The first phase, the MVP, is the smallest Whiteboard with which the team can run a real working session on a shared board (a brainstorm, a retro, a flow) without opening FigJam, and in which it feels smooth.

## 2. How to read this document

### The four phases

| Phase | Test for a feature to be in it |
|---|---|
| MVP | A real working session on a shared board cannot run without it. |
| Phase 2: daily use | The team misses it in everyday work or in workshops, but a session runs without it. |
| Phase 3: moving over | It helps people leave FigJam for good. Whiteboard imports a CSV or a list; whole FigJam boards are rebuilt by Pana. |
| Not planned | We decided not to build it. It is listed with the reason, so nobody thinks we forgot it. |

### The block used for each MVP feature

- **What it is.** One or two sentences.
- **How you use it.** The steps, in order.
- **Rules.** Limits and edge cases.
- **Who.** Which role can do it. "Editor" there means everyone who can change content: the Host, Admins, the board's Owner and its Editors. Rights only the Owner, the Host and Admins have say "Owner".
- **Different from FigJam.** Only when it differs.
- **Depends on.** Only when it relies on something not yet tested on Pana.

Phones are covered once, in 6.11, because in the MVP a phone only looks at the board.

Phase 2 and Phase 3 features get a shorter block.

### Two marks

- **(proposed)** marks a detail the writer filled in so the description is complete. Juan did not decide it in the session. Section 11 collects them.
- **Depends on** points to a platform fact in section 11.

## 3. People, access and roles

The model below was redesigned from scratch on 10 Dec 2026, after the FigJam design review with Camila, Adolfo and Juan Ramírez. It replaces Group managers, Access requests and the admin who kept People and Groups (step 15 parts as built in 0.14.x and 0.15.x), and the design of issue #163 (Private boards, every Group member viewing the Group's boards, a People page), written in earlier the same day and never built. It has two levels, like the Linear trick: the whole trick (Host, Admins, Collaborators) and each board (Owner, Editor, Viewer).

### The Host, Admins and Collaborators

- **One company host.** A team runs Whiteboard on one company Pana. Every shared board of the company lives there, so the boards stay when a person leaves. Decided 7 Dec 2026.
- **The Host** is the person who hosts Whiteboard: it is installed on the Host's Pana. There is exactly one Host and nobody can remove them. Because the data sits on that Pana, the Host can always see every board. Whiteboard says this openly instead of pretending boards are private from them. The Host was called "Host owner" until 10 Dec 2026; the machine is "the Host's Pana".
- **Only the Host** shares Whiteboard with a person's Pana (Pana does that, not Whiteboard), marks and unmarks Admins, creates and edits Groups, and removes a person from Whiteboard. Decided 10 Dec 2026.
- **Admins.** The Host can mark any Collaborator as an Admin. An Admin sees and manages every board without being added: opens it, changes who has access to it, renames, duplicates, deletes and restores it. That is all an Admin has beyond everyone else: an Admin does not keep People or Groups, and does not mark other Admins. Decided 10 Dec 2026.
- **Collaborators.** Everyone the Host shared Whiteboard with is a Collaborator. Every Collaborator can create boards. A Collaborator sees the boards they own, the boards that give them access of their own, and the boards of the Groups they are in. The word "guest" is retired.
- **Working alone.** A person who is not part of a team installs Whiteboard on their own Pana and is its Host.
- **The cost.** If the Host's Pana is offline, everyone loses every board at once until it is back (see 4).

### Who can join

- Access goes from Pana to Pana. A person joins through their own Pana, never through a typed email or a link.
- A Collaborator does not install Whiteboard. They use the Host's live copy.
- Two things must be true for a Collaborator to open a board: the Host shared Whiteboard with the person's Pana, and the board gives them access (a row of their own, or the board's Group).
- A person without Pana cannot join. They watch someone's shared screen.
- There are no public links, no anonymous visitors and no "anyone with the link" option. This holds in every phase.

### People and Groups

- **People** are the people Whiteboard knows on the Host's Pana: every Collaborator who has opened it, plus anyone from the Host's Circle whom someone picked for a board or a Group before their first visit. Each person is known by their Pana user. A person picked from the Circle is matched to their Pana user on their first visit, once the Host has shared Whiteboard with them in Pana. Everyone picks from People and the Host's Circle by name; only the Host's People dialog shows emails.
- **Groups.** A Group is a named set of people from People, for example "Design" or "Client X workshop". Only the Host creates, renames and deletes Groups and decides who is in them. A person can be in several Groups, or in none. A Group has no managers and no powers of its own. Decided 10 Dec 2026.
- **A board belongs to one Group at most.** When a board has a Group, everyone in that Group has access to it, for as long as they stay in the Group. The link is live: a person the Host adds to the Group gets access, a person taken out loses the access that came only through the Group. Decided 10 Dec 2026.
- **The Group's Role.** A board's Group always gets "can edit". There is no "can view" for a Group and nothing to pick (11 Dec 2026, Juan decided; before, it was "can view" unless the Owner changed it). To let someone in the Group only view, the Owner gives them a row of their own with "can view".
- **People outside the Group.** The Owner can give any person on People, or in the Host's Circle, a row of their own on the board, with "can edit" or "can view". A person's own row decides their Role over their Group's, up or down.
- **New boards are private.** The New board dialog has a Group picker set to "No group". A new board is seen only by its Owner, the Host and the Admins until someone shares it on purpose. Any Collaborator can pick any Group. The Owner, the Host and Admins can set, change or clear the board's Group later in "Who has access". Decided 10 Dec 2026, following the meeting: "the default is no one, so sharing is on purpose".
- **Deleting a Group.** The Host can delete a Group at any time. Its boards become "No group": they keep their Owner and their own rows, and the Group's people lose the access that came only through it. The Host sees how many boards will lose the Group's access before confirming.
- **A trick cannot share itself.** Pana lets only the Host share a trick, from the share panel or from chat. Whiteboard cannot do it for them.
- **Moving over from 0.15.x.** On the day this ships, Groups keep their names and people, Admins stay Admins, Group managers become plain Group members, so they no longer see the Group's boards they were not on, and open access requests are dropped. Every board keeps its Owner and its Member rows and Roles, and starts with "No group", so nobody gains access they did not have. Decided 10 Dec 2026.

### How someone gets in, step by step

1. The Host shares Whiteboard with the person's Pana, once, in Pana's share panel or in chat. The person sees the Host's Whiteboard in their sidebar with "Pending invitation" and accepts it once.
2. The person opens the Host's Whiteboard. Whiteboard adds them to People, linked to their Pana user, with their Circle name or a name made from their email. Nobody types their own name.
3. The person can create boards straight away. To bring them onto an existing board, the board's Owner (or the Host or an Admin) opens "Who has access" and picks them by name with a Role, or the Host puts them in the board's Group.
4. The person opens the Host's Whiteboard from their sidebar and sees the boards they have access to.

Someone picked from the Circle before their first visit shows "Hasn't opened Whiteboard" until they accept the share and open Whiteboard. "Who has access" reminds an Owner that a person missing from the list needs the Host ("Ask <Host's name>").

If the person also hosts boards of their own, their sidebar shows their own Whiteboard and one more entry for each Host who shared with them. These are separate: in the MVP your own Whiteboard does not list boards that live on someone else's Pana. With one company host this is rare. One list of your own and shared boards is planned for Phase 2, after a test (see 7.1).

### Two ways to share Whiteboard

Pana shares a trick in two ways. Whiteboard uses both, for different things.

- **Collaborate** is how people join boards. The Host shares Whiteboard with a person's Pana. That person then uses the Host's live copy: they see their boards and work on them, but they cannot change Whiteboard's code, skills or routines. The steps above are this.
- **Publish** is how a person working alone, or another company, gets their own Whiteboard. They receive an empty copy: the code only, with no boards and no members. They install it and become its Host. Publish never carries a board's content. Moving a board from one Host to another is "Copy between hosts", in Phase 2 (see 7.1).

### Roles

Each board has one Owner, any number of Editors and any number of Viewers. Roles are set per board: the same person can be the Owner of one board, an Editor on another and a Viewer on a third. The Host and Admins are above the roles: they manage every board without having a role on it.

| What you can do | Host | Admin | Owner | Editor | Viewer |
|---|---|---|---|---|---|
| See the board live and who is here | yes | yes | yes | yes | yes |
| Open links in text | yes | yes | yes | yes | yes |
| Add, edit, move and delete content | yes | yes | yes | yes | no |
| Lock and unlock elements and sections | yes | yes | yes | yes | no |
| Export to PNG | yes | yes | yes | yes | no |
| Change who has access: people, Roles, the board's Group | yes | yes | yes | no | no |
| Rename and duplicate the board | yes | yes | yes | no | no |
| Delete the board (to Trash) and restore it | yes | yes | yes | no | no |
| See and manage every board | yes | yes | no | no | no |
| Share Whiteboard with a person's Pana, in Pana | yes | no | no | no | no |
| Mark and unmark Admins | yes | no | no | no | no |
| Create, edit and delete Groups, decide who is in them | yes | no | no | no | no |
| Remove a person from Whiteboard | yes | no | no | no | no |

- **Every Collaborator creates boards.** The person who creates a board becomes its Owner. Creating comes from being a Collaborator, not from a role on a board, so it is not in the table.
- **One Owner per board, for good.** The Owner is the person who created the board. Ownership is never handed over: there is no "Make owner". The Owner always has edit and cannot be removed from the board. Decided 10 Dec 2026.
- **Duplicating.** The Owner, the Host and Admins duplicate a board. The copy has the content, not the people: the person who duplicates is its Owner and it has "No group" (proposed).
- **Removing a person from Whiteboard.** Only the Host, from the People dialog. The person loses access to every board and leaves every Group, and the Host becomes the Owner of the boards they owned: the one time a board changes Owner. Whiteboard cannot stop the Pana share; the Host also stops it in Pana's share panel. If the share is still there and the person opens Whiteboard again, they are back in People with no access (proposed). Decided 10 Dec 2026.
- **Unmarking an Admin.** The Host unmarks them in the People dialog. They keep their own boards and rows and lose the rest at their next call.
- **Every call is checked.** The platform tells the Host's Whiteboard who is calling: the Host, or a Collaborator with their Pana user id and email. The server sets this, so it cannot be faked. Whiteboard finds the person in People by their Pana user and works out their Role on the board: Host, Admin, Owner, their own row, then the board's Group. The interface also hides what your Role cannot do.
- **A Pana is not a member.** Your Pana acts as you, with your Role on that board, and nothing more (see 6.9).
- **A phone is always view-only**, whatever your Role (see 6.11).

**Different from FigJam.** FigJam has an owner and "can edit" and "can view", like Whiteboard, and an organisation admin above them. FigJam's teams own files; Whiteboard's Groups only give access to the boards that pick them. Voting is in the MVP (see 6.14), with a time limit on each round. FigJam's other facilitator tools (the shared timer, hide) are in Phase 2.

## 4. How it works on Pana

This section explains the limits that shape the features. The detail is in `pana-platform.md`.

- **Boards live on the host's Pana.** If the host's Pana is offline, its boards are offline. Nobody can open them until it is back. With one company host, that means every board of the company at once.
- **Your own changes show at once.** What you do appears in your browser straight away and is saved in the background. You never wait for the server to see your own change.
- **Other people's changes arrive by asking, not by pushing.** Pana has no live channel for tricks. Each open board asks the host's Pana for news about once per second. So other people's changes appear after about one second, not instantly.
- **A selection lock.** While someone has an element selected, others see a border in that person's colour with their name, and cannot select, move, change or delete it. Selecting anything in a table holds the whole table. This is what makes the collaboration visible, and it avoids almost every conflict (see 6.7).
- **Last write wins, per property of an element, as a backstop.** Two people can only change the same element in the rare case where both select it in the same second. Then the later change stays, one property at a time. Two people changing different elements never conflict.
- **Everything saves by itself.** There is no save button.
- **Pana shares the whole trick, Whiteboard limits each board.** A share in Pana gives access to the trick, always with "edit" rights. Which boards a Collaborator sees, and whether they may edit, is Whiteboard's own check.
- **Development and releases go through Backstage and GitHub.** Claude Code writes the trick in this repo, `juanelojga-turbotime/pizarra`, and opens a pull request for each finished step. Juan merges it there, and Backstage installs it. The Development channel follows the `release/next` branch and the Production channel follows `main`. Going back means pinning an earlier release in Backstage. The full loop is in `whiteboard-tech.md`, section 12.
- **Collaborators always see the Host's release.** They use the host's live copy, so there is nothing for them to install or update. The company host installs Whiteboard from the repo through Backstage. A person working alone, or another company, gets an empty copy through Publish (see 3).
- **Code and data are separate.** Backstage versions the code only. Board data stays in the trick's data folder on the host's Pana across releases and must be backed up separately.
- **Size limits.** One call carries about 100 KB of changes and must finish in 30 seconds. Big batches are sent in several calls, and very large boards are loaded in parts.

## 5. Look and feel: the Pana design system

Whiteboard uses the Pana design system and its components for every control. This is the "Design System" trick shared by Camila (trick id `com.turbo.paco-template`), also known as the PACO kit. Juan confirmed this on 4 Dec 2026: we do not copy FigJam's styles. FigJam is a reference for behaviour and feel only.

### Rules Whiteboard follows

These come from the design system's own `DESIGN.md`.

- Reuse a design system component whenever one does the job. Do not restyle it locally.
- Every colour, space, corner radius, font size, shadow and motion value comes from a design system token. No hand-picked colour values.
- Icons are Hugeicons only.
- Light and dark themes, and every state of every control, are designed.
- Pana already draws the frame around a trick: the title, back, share, refresh, expand and close. So Whiteboard shows no title bar, no back button and no close button of its own. It starts straight with the board list or the board. Inside a board, "All boards" in the board's name menu goes back to the list (issue #45, 8 Dec 2026).
- The design system is a starting point, not a ceiling. Where it has no component, the new part is built from its tokens. In Whiteboard that part is the canvas and the elements on it.

### Polish

The meeting of 4 Dec asked for a board that people who care about design enjoy looking at, not a bare one. Whiteboard gets that from the design system's own tokens:

- a soft dot grid on the board;
- soft shadows on stickies and cards, from the Elevation tokens;
- pastel stickies, shapes and sections, from the nine `--pana-tint-*` colours;
- one icon style throughout (Hugeicons);
- a small hover and press motion on everything you can click or drag, from the Motion tokens.

### Which component is used where

| Part of Whiteboard | Design system component |
|---|---|
| Bottom toolbar | ToggleButtonGroup of ToggleButtons, one per tool; IconButton for one-shot actions such as undo |
| Name of each toolbar icon | Tooltip |
| Options of the selected element (colour, straight or elbow) | A floating bar, with a ToggleButtonGroup of small icon buttons (each with a Tooltip, the current one pressed) for either-or choices and Switch for on-off choices (spec #178). Dialogs keep the SegmentedControl |
| Controls on the board (toolbar, zoom, board menu, Members, More, vote bar, options bar) | The design system's small size, so controls side by side have one height, in the quieter ghost or secondary variants; only the active tool has the accent fill (spec #178). Dialogs, the board list and panels keep their sizes |
| Right-click menu on an element or on the canvas | ContextMenu, always with a matching Dropdown ("More" button) so touch users reach the same actions |
| Board list (home screen) | Card per board in a grid, EmptyState when there are none |
| Board actions: rename, duplicate, delete | Dropdown on the card |
| Confirm deleting a board | AlertDialog |
| Trash | Dialog or BottomSheet with a List of deleted boards, each with "Restore" |
| New table: rows and columns | Popover with NumberInput |
| Who has access (the Members button) | Dialog or BottomSheet with a Typeahead, SegmentedControl and Add button, a search field, Lists with Avatars, section buttons with count Badges, and Dropdowns for a person's Role and the board's Group |
| People (the Host only) | Dialog or BottomSheet, with List of people (the Host's row first, with a Badge "Host · you"), Badges for each person's Groups and for "Admin", Badge for "Hasn't opened Whiteboard", Dropdown for rename, Make Admin or Remove Admin, and Remove from Whiteboard, and for "Groups" a second step in the same Dialog: a back Button, AvatarGroup per Group, and checkboxes to add people |
| Groups view (in the People dialog) | List of Groups, Button "New Group", TextInput for the name in the same Dialog step, AvatarGroup per Group, List of a Group's people with a "Remove from Group" button, checkboxes for "Add people" |
| New board: pick the Group | Selector inside the New board Dialog, set to "No group", listing every Group |
| Board list filter | Dropdown at the top of the board list: All, Mine, Shared with me, a divider, then one item per Group |
| "Who is here" | AvatarGroup, with "+N" when there are many |
| "Copied", "Board duplicated", "Undo" after delete | Toast |
| "Host is offline", "View only", "Best on a computer" | Banner |
| "Not saved, retrying" on an element | A small mark drawn on the canvas next to the element (see 6.10) |
| Loading a board | Skeleton for the board list, Spinner on the board |
| Zoom control | ButtonGroup: minus, percentage, plus, fit |
| Export dialog | Dialog with RadioList (whole board, selection, one section) and Switch (2× size) |
| Help text next to a setting | InfoTip |
| Shortcuts panel ("?" button) | Dialog on wide screens, BottomSheet on narrow ones, with a List of tools and keys |
| Hint on an empty board | EmptyState, centred on the board |
| First-use tips | Popover pointing at the toolbar, with "Next" and "Got it" |

Nothing that floats over the board covers a control, a section's name or a selection handle (issue #41, 0.12.3). A Toast on the board shows above the bottom toolbar, not on it. The options of a selected section sit above the section's name. When a handle of the selected element lies under a control at the top or the bottom of the board (for example "Members"), that control fades and lets clicks through until the handle moves away, so the handle can always be grabbed.

### What is drawn by Whiteboard itself

Stickies, shapes, text, tables, arrows and sections are drawn on the canvas. They are not design system components. Their colours, fonts, corner radii and shadows still come from the design system's tokens, so the board matches the rest of Pana in both themes.

The board looks clean and flat. It does not imitate hand drawing.

## 6. MVP: every feature in detail

### 6.1 The canvas

#### Infinite canvas

- **What it is.** One endless board with a dot grid. There are no pages and no edges.
- **How you use it.** Open a board and you see its content, zoomed to fit.
- **Rules.** Only what is on screen is drawn, so a board with thousands of elements stays smooth.
- **Who.** Everyone.

#### Pan

- **What it is.** Moving your view across the board.
- **How you use it.** Hold Space and drag. Or pick the hand tool and drag. Or scroll with two fingers on a trackpad. With a mouse wheel, scroll moves up and down and Shift plus scroll moves sideways.
- **Rules.** Panning moves only your own view.
- **Who.** Everyone.
- **Depends on.** Which keys reach the trick (section 11, item 2).

#### Zoom and zoom to fit

- **What it is.** Getting closer or further away, from 10% to 400% (proposed range).
- **How you use it.** Ctrl or Cmd plus the mouse wheel, pinch on a trackpad, or the minus and plus buttons next to the percentage. "Fit", or Shift plus 1, shows the whole board.
- **Rules.** Zoom centres on the pointer. Text stays sharp at every zoom level. Below 30% zoom the board is drawn simply, so it stays smooth: elements as coloured boxes, text as soft grey lines, section names still readable.
- **Who.** Everyone.

#### Back to content

- **What it is.** A button that appears when you are far from everything on the board. One click brings you back.
- **How you use it.** Click "Back to content" above the toolbar.
- **Rules.** It only shows when nothing on the board is in view.
- **Who.** Everyone.

#### Select

- **What it is.** Choosing what your next action applies to.
- **How you use it.** Click an element. Shift-click adds or removes one. Drag on empty board to draw a box; everything the box touches is selected. Ctrl or Cmd plus A selects everything.
- **Rules.** Selecting an element puts a selection lock on it for everyone else (see 6.7). You cannot select an element someone else has selected. Box select and select all skip locked elements and elements other people have selected. Selecting a section does not select what is inside it. Other people's changes arriving never clear your selection.
- **Who.** Editor. Viewers cannot select.

#### Move and nudge

- **What it is.** Changing where an element is.
- **How you use it.** Drag the selection. Or press the arrow keys to move it a little; Shift plus an arrow moves it further.
- **Rules.** Arrows attached to a moved element follow it. Dragging a section also moves what is inside it at that moment (see 6.6). A locked element cannot be moved until an editor unlocks it. Trying to drag it shows a short message, "Locked. Unlock it to move it.", once per drag.
- **Who.** Editor.

#### Resize

- **What it is.** Changing an element's size.
- **How you use it.** Drag a handle on the edge or corner of the selection. Hold Shift to keep the proportions. Hold Alt (Option on a Mac) to grow or shrink from the centre: the opposite side moves by the same amount, so the centre stays where it was. Alt and Shift work together.
- **Rules.** Each kind of element resizes in its own way. Stickies have two widths and grow in height by themselves (see 6.2). Shapes and sections resize freely. Tables resize by their columns (see 6.5). Arrows have no size; you move their ends. Alt works on shapes and sections only, the elements that resize freely; stickies and tables keep their own rules. Alt counts while it is held: let go of it during the drag and the opposite side stays put again. The minimum sizes stay the same. The new size is sent once, when you let go, as for every resize (issue #178, 10 Dec 2026). The shortcuts panel lists it.
- **Who.** Editor.

#### Alignment guides

- **What it is.** While you move or resize, the selection snaps to the edges and centres of the elements near it, and a thin blue guide shows what it lines up with.
- **How you use it.** Drag as usual. Hold Ctrl or Cmd to move or resize freely, without snapping. The shortcuts panel lists it.
- **Rules.** An edge snaps to an edge and a centre to a centre, within 6 screen pixels (8 with a finger) at every zoom. A snap holds 2 pixels longer before it lets go, so it does not jitter. Moving also snaps to an equal gap: centred between two neighbours, or the same gap as two elements already in the row or column; the guide shows the gap in board units. Resizing snaps only the edges being dragged, to nearby edges or to a neighbour's width or height; it does not snap with Shift or Alt, and a text box snaps its width only. At most one guide shows on each axis, the one for the snap that won, and only where the element really ends up. Elements in view (and a screen around it), up to the 300 nearest, are snapped to; arrows and what other people have selected are not. An Alt-drag copy may snap to its originals; when that would take it back onto them, the copy follows the pointer instead and is made where it is shown. A snapped position is a whole board unit, as every drop is; a line that falls between whole units (an odd width's centre, a text box's edge) is not snapped to, so every snap shows its guide. Nothing is sent while you drag (proposed, PR #208).
- **Who.** Editor.

#### Delete

- **What it is.** Removing the selection.
- **How you use it.** Press Delete or Backspace, or choose Delete in the right-click menu.
- **Rules.** Deleting a shape leaves its arrows in place with a free end. Deleting a section deletes only its frame; what was inside stays on the board (proposed). A toast offers Undo. You can always undo your own delete.
- **Who.** Editor.

#### Copy, paste and duplicate

- **What it is.** Making more of what you already have.
- **How you use it.** Ctrl or Cmd plus C, then V. Ctrl or Cmd plus D duplicates in one step. Alt-drag (Option-drag on a Mac) also drags out a copy: the original stays where it is and a see-through copy follows the pointer; let go and the copy is made there. Escape during the drag cancels it. With the mouse: Duplicate and Copy are in the element's right-click menu and in its "More" menu, with their keys next to the name. A right-click on empty board offers Paste, which lands where you clicked (issue #45, 8 Dec 2026).
- **Rules.** A copy lands next to the original, or at the pointer when you paste. With Alt-drag, Alt is read when the drag starts. Nothing is sent while you drag, so other people see the copy only once you let go; a cancelled drag sends nothing. The copy is made the same way as Duplicate: one change and one undo step, the copy becomes the selection, and arrows inside the selection are copied with it (issue #178, 10 Dec 2026). Paste from the menu uses what you copied in Whiteboard; text from another app comes in with Ctrl or Cmd plus V only, because a menu cannot read your computer's clipboard. Copying also puts the text of the copied elements on your computer's clipboard, so you can paste it into chat, email or a document. Copying a section copies what is inside it at that moment. Arrows between copied elements are copied with them. Pasting plain text from another app makes one text box.
- **Between boards.** You can copy on one board, go back to the board list, open another board of the same host and paste there. This is how you reuse what you already made without a template. It works inside one host's Whiteboard, in the same browser tab. Copying between two hosts' Whiteboards comes in Phase 2.
- **Who.** Editor.
- **Depends on.** Reading the clipboard on paste (section 11, item 3). If Pana blocks it, copy and paste still work inside Whiteboard, but not from other apps.

#### Undo and redo

- **What it is.** Stepping back through your own changes, and forward again.
- **How you use it.** Ctrl or Cmd plus Z to undo, with Shift to redo. Both are also in the toolbar.
- **Rules.** Undo only touches your own changes, never someone else's. If someone changed the same thing after you, for example moved the sticky you moved, undo leaves their change and says who and what, for example "Marta changed “Onboarding” after you, so it was not undone.", with Show to find it. When you are alone on the board, undo never says so (issue #219). After each undo or redo a short hint says what it did, for example "Undo: paste, 3 elements" or "Undo: new section" (issue #218). A paste or a duplicate is one step. Every section change is one step: create (with the name you type right away), rename, resize, move with its contents, and delete. The history is kept in your browser and is lost when you close the board. Changes your Pana made are not in it, because they came through chat; to take them back, ask your Pana to undo its last change (see 6.9).
- **Who.** Editor.

#### Layer order

- **What it is.** Deciding what sits on top when elements overlap.
- **How you use it.** Right-click and choose "Bring to front" or "Send to back".
- **Rules.** Sections always sit behind everything else.
- **Who.** Editor.

#### Toolbar and shortcuts

- **What it is.** One bar at the bottom of the board holds every tool. Each tool also has a key.
- **How you use it.** Click a tool or press its key. Planned keys: V select, H hand, S sticky, T text, R rectangle, O ellipse, D diamond, A arrow, F section, Shift plus 1 fit. The table tool has a button only (proposed). Escape returns to select. While you type in a sticky, one Escape ends the typing and returns to select (issue #45, 8 Dec 2026).
- **Rules.** Hovering a tool shows its name and key. The bar shows only what your role can use. The toolbar and all dialogs can be used with the keyboard alone. The "?" button lists every shortcut (see 6.13).
- **Who.** Everyone sees the tools their role allows.
- **Depends on.** Which keys reach the trick (section 11, item 2).

### 6.2 Sticky notes

#### Sticky note

- **What it is.** A coloured note with text. The main element in every brainstorm and retro.
- **How you use it.** Press S or pick the sticky tool, then click the board. The note appears and you type straight away. Click away to finish; the sticky tool stays on, so the next click makes the next sticky. Press Escape to finish and go back to select in one step. Double-click a sticky to edit it again.
- **Rules.** A sticky holds text only. The text keeps one readable size; it does not shrink to fit.
- **Who.** Editor.
- **Different from FigJam.** In FigJam, dragging a corner shrinks the note and its text. In the MVP the text size never changes.

#### Colours

- **What it is.** A fixed set of sticky colours, taken from the design system's tint tokens.
- **How you use it.** Select one or more stickies and pick a colour in the options popover. The last colour you used is the colour of your next sticky.
- **Rules.** You cannot pick a free colour. Text is always dark, so it stays readable on every colour in both themes.
- **Who.** Editor.

#### Two widths and growing height

- **What it is.** A sticky is either square or wide. Its height grows as you type.
- **How you use it.** Select the sticky and click its side handle, the circle on the middle of its right edge, to switch between square and wide. The side handle is the only way to change the width.
- **Rules.** There are only these two widths. A long paragraph makes the note taller, never wider.
- **Who.** Editor.

#### Author name

- **What it is.** The name of the person who made the sticky, shown small in its bottom corner.
- **How you use it.** It appears by itself. A switch in the options hides or shows it, for one sticky or for a whole selection.
- **Rules.** The name is the person's name in People, because Pana gives Whiteboard the caller's email and id but not a name. A sticky made by a Pana shows "<person>'s Pana". Hiding the name does not remove who wrote it from the data; an editor can show it again.
- **Who.** Editor can toggle it.

#### Quick-add

- **What it is.** A fast way to build a row of stickies or a flowchart: a plus beside a sticky or shape adds the next one, joined by an arrow.
- **How you use it.** Hover a sticky or a shape. One plus shows, on the side nearest the pointer; move the pointer toward another side and the plus moves there. Point at the plus to see a see-through preview of what a click adds: the new element and the arrow that joins it. Click the plus. On a sticky, a new sticky of the same colour and width appears on that side; on a shape, the same shape with the same size and fill. An arrow bound to both joins them, and you type in the new one straight away. Drag from the plus onto another element to draw only an arrow to it; drag to empty board to put the new element there. Ctrl or Cmd plus Enter while typing in a sticky adds one to the right.
- **Rules.** Only the plus that shows takes a click. The plus stays while the pointer moves from the element out to it, at any zoom. No plus shows on an element someone else holds, or while you type. The arrow uses the last arrow style you picked. The new element and its arrow are one change and one undo step. The row and column pluses of a table are not Quick-add and work as before (see 6.5). Quick-add on shapes moved from Phase 2 into the MVP as built (issue #178, 10 Dec 2026).
- **Who.** Editor.

### 6.3 Shapes and text

#### Shapes

- **What it is.** Rectangle, ellipse and diamond. Used for flows and diagrams.
- **How you use it.** Press R, O or D, or pick the shape tool, then click or drag on the board. A click makes a shape 200 by 200; a drag draws its box, and Shift keeps it square (proposed). The tool then goes back to Select.
- **Rules.** Shapes resize freely from their corners and sides; Shift keeps the proportions. They never show an author name.
- **Who.** Editor.
- **Different from FigJam.** FigJam has 14 basic shapes and 16 flowchart shapes. The MVP has three. The rest come in Phase 2.

#### Text inside a shape

- **What it is.** Every shape can hold text, centred.
- **How you use it.** Double-click the shape and type.
- **Rules.** Resizing the shape does not change the text size. If the text does not fit, the shape grows in height (proposed).
- **Who.** Editor.

#### Fill

- **What it is.** The colour inside a shape.
- **How you use it.** Select the shape and pick a colour from the palette, or choose "No fill" to keep only the outline.
- **Rules.** Colours come from the same fixed palette as stickies. The outline takes its colour from the fill. A new shape takes the last fill picked for a shape, blue at first (decided by Juan, 7 Dec 2026).
- **Who.** Editor.

#### Text box

- **What it is.** Text on the board that is not inside a shape. Used for titles and instructions.
- **How you use it.** Press T, click the board and type. Choose one of three sizes: small, medium, large. The size is in the formatting bar while you type, next to bold, lists and links (spec #178). It is not in the options bar of a selected text box, which shows only More (10 Dec 2026).
- **Rules.** Click for a box that grows sideways as you type. Drag for a box with a fixed width that wraps. Dragging a side handle sets a fixed width. The sizes are 16, 24 and 40 board units; a new text box is medium (proposed). A size is for the whole text box, never for some of its words. The size changes one text box at a time, while you type in it. A text box left empty is removed when you stop editing.
- **Who.** Editor.
- **Different from FigJam.** FigJam has four fonts, five preset sizes and custom sizes. The MVP has one font and three sizes.

#### Bold, lists and links

- **What it is.** Simple formatting inside stickies, shapes, text boxes and table cells.
- **How you use it.** While editing text, select some of it and press Ctrl or Cmd plus B for bold, or use the small formatting bar: bold, bullet list, numbered list, indent, outdent, link. For a link, paste or type the address.
- **Rules.** A link opens in a new browser tab. It works for viewers too: a viewer clicks the link. An editor's click selects the element as usual, and Ctrl or Cmd plus click opens the link; hovering a link shows its address (decided by Juan, 7 Dec 2026). With nothing selected, the link button adds the address itself as a link. A numbered list counts by itself as you add or remove lines. Enter on an empty list line ends the list.
- **Nested lists.** A list line can be indented up to three levels, so a card can hold an outline such as "1. Whiteboard, a. Section, i. no grouping". Tab indents the line and Shift plus Tab moves it back. A numbered list counts 1, 2, 3 at the first level, a, b, c at the second and i, ii, iii at the third. Bullets and numbers can be mixed across levels. In a table cell, Tab still moves to the next cell, so indent there with the formatting bar (proposed).
- **Who.** Editor. Everyone can open links.

### 6.4 Arrows

#### Arrow tool

- **What it is.** A line with an arrowhead that connects two elements and stays connected. The head is open: two short lines at the end, as wide as the line (spec #178). The board, PNG export and the Quick-add preview draw the same head.
- **How you use it.** Press A. Drag from one element to another. While you drag over an element, dots show where the arrow can attach. Drop on a dot and the end is attached to that side. Drop anywhere else on the element and the end is attached too, on whichever side faces the other end, so it turns as the elements move (built in step 5). To change an end later, select the arrow and drag the handle on that end.
- **Rules.** An arrow can attach to shapes, stickies, text boxes, tables and sections, not to another arrow, and not with both ends on the same element. Moving or resizing an attached element moves the arrow with it. An end dropped on empty board stays free and does not follow anything. Dragging a selected arrow moves its free ends only. Deleting an element leaves its arrows with a free end where they were. A new end cannot go on a locked element. A new arrow is straight, or takes the style last picked for an arrow.
- **Who.** Editor.

#### Straight or elbow

- **What it is.** Two arrow styles: a straight line, or a line with right-angle bends.
- **How you use it.** Select the arrow and choose the style in the options.
- **Rules.** An elbow arrow picks its own route around the two elements. It steers around those two only, not around other elements in its way: an arrow from the last step of a row back to the first runs below the row only when both its ends sit on the bottom side (spec #183). You cannot move the bends by hand in the MVP.
- **Who.** Editor.

#### Label

- **What it is.** An optional short text on the arrow, such as "yes" or "no".
- **How you use it.** Double-click the arrow and type. Enter on a selected arrow, or "Edit label" in its menu, does the same.
- **Rules.** The label sits half way along the arrow and moves with it. A click on the label selects the arrow. The label has the same bold, lists and links as other text (built in step 5).
- **Who.** Editor.

### 6.5 Tables

#### Basic table

- **What it is.** Rows and columns of text cells, for lists, comparisons and plans.
- **How you use it.** Pick the table tool, choose the number of rows and columns, and click the board. Click a cell of the selected table to select it, then type, double-click it or press Enter to edit it (double-click any table to edit the cell under it). With a cell selected, the arrows move, Shift plus an arrow or Shift plus a click selects a range, and a drag across cells sweeps a range instead of moving the table (press Escape to go back to the whole table). Delete clears the selected cells, and copy, cut and paste work on them as tab-separated text, so a range from a spreadsheet pastes in and grows the table if needed. Tab moves to the next cell; Tab in the last cell adds a row. A selected table shows a handle above each column and beside each row. Hover near the handles and click the plus on a row or column edge to add one there; click a handle to select that row or column and press Delete to remove it. Drag the line between two columns, in the table or between their handles, to resize a column.
- **Rules.** Each cell holds text with the same formatting as a sticky. A row grows in height to fit its tallest cell. A table has at least one row and one column, and at most 50 rows and 20 columns. A table too big to save in one call (about 90 KB of text) is refused, and the person sees why. The first row is drawn as a header: a light tint behind it and a stronger line under it. Every table has it; it is drawing only, so nothing is stored for it (issue #45, 8 Dec 2026). A switch to turn it off comes with "More for tables" in Phase 2. The whole table moves, copies and deletes as one element. Selecting the table or anything in it, typing in a cell included, holds the whole table: one person works on a table at a time (see 6.7).
- **Who.** Editor.
- **Different from FigJam.** No cell colour, no merged cells, no paste from a spreadsheet and no CSV in the MVP. They come in Phase 2.

### 6.6 Sections and control of the board

#### Section

- **What it is.** A named, coloured frame behind part of the board, to organise it.
- **How you use it.** Press F, or pick the section tool, and drag a frame. Or select some elements, right-click and choose "Create section". Double-click the name above the frame to rename it.
- **Rules.** An element is inside a section when its centre is inside the frame; a sticky half in and half out goes with the section only if its centre is in. Dragging a section moves whatever is inside it at the moment you start dragging. Nothing else links an element to a section: you can move an element in or out freely. Selecting and sorting stickies inside a section never drags the section itself. Sections cannot sit inside other sections in the MVP.
- **Who.** Editor.
- **Different from FigJam.** FigJam remembers which elements belong to a section and allows sections inside sections. Whiteboard only looks at what is inside the frame when you drag it.

#### Section colour

- **What it is.** A background colour for the section, for colour coding. The colour is light, with a clear border in the same colour, and stays visible on the dark board too.
- **How you use it.** Select the section and pick a palette colour.
- **Who.** Editor.

#### Lock and unlock

- **What it is.** Protecting an element or a section's frame from being moved or changed by accident.
- **How you use it.** Select it, then right-click and choose Lock, or press Ctrl or Cmd plus Shift plus L. Do the same to unlock.
- **Rules.** A locked element cannot be moved, edited, deleted or connected to until someone unlocks it. It shows a small lock when selected. Dragging it says "Locked. Unlock it to move it." (issue #45, 8 Dec 2026). Locking a section locks its frame only; to lock what is inside, select it too (proposed).
- **Who.** Editor.
- **Different from FigJam.** Same as FigJam: any editor can lock and unlock.

### 6.7 Working together

#### Live changes

- **What it is.** Everyone on the board sees everyone's changes.
- **How you use it.** Nothing to do. It is always on.
- **Rules.** Your own change shows at once on your screen. It reaches others within about one second. When a browser tab is in the background it asks for news less often, every 3 to 5 seconds. If two people change the same property of the same element at once, the later change stays; changes to different properties both stay.
- **Who.** Everyone.
- **Different from FigJam.** FigJam is instant. Whiteboard is about one second behind for other people's changes.
- **Depends on.** The load test with about 20 people (section 11, item 6).

#### Who is here

- **What it is.** A row of avatars at the top of the board, one per person on it now.
- **How you use it.** Look at it. Hover an avatar to see the name.
- **Rules.** The avatar is the person's initial in their colour. When there are many, the row ends in "+N". While a Pana is working on the board, its person's avatar shows "<person>'s Pana" and what it did, for example "Juan's Pana added 20 items", for a few seconds.
  - **People colours** (9 Dec 2026, #135). Each person has their own colour, one of ten strong colours that are far apart and carry white text well. It comes from the person's email, so it is the same on every board, in the members panel, in People and on the board cards. On one board, two people never share a colour while there are ten or fewer: someone whose colour is taken gets the next free one and keeps it until they leave. A Pana is shown in a light shade of its person's colour with a dashed edge, so you can tell the person and their Pana apart. These colours are only for people; stickies, shapes and sections keep the design system's colours.
- **Who.** Everyone.
- **Different from FigJam.** No live cursors in the MVP. They come in Phase 2.

#### Selection lock

- **What it is.** What you have selected is yours until you let go. Others see who has it and cannot touch it. This is how people see each other working in the MVP.
- **How you use it.** Select an element, or several. Others see a border in your colour around each one, with your name. Typing in an element is part of having it selected. When someone holds or changes several elements at once, their name shows once, next to the topmost of them that is on screen, not on every element.
- **Rules.** While you hold an element, nobody else can select, move, resize, restyle, delete or type in it. Selecting anything in a table holds the whole table. The lock ends when you click away, or 5 seconds after your browser stops renewing it, for example if your connection drops. What you type reaches others about once a second while you type, so they read it a second or two behind. The text they see only grows as you type: letters never disappear and come back. If two people select the same element in the same second, the first one keeps it; the other's selection is dropped, along with anything they typed, and they see who has it. While a Pana changes an element, it holds it in the same way, shown as "<person>'s Pana". Decided 7 Dec 2026; it replaces the earlier text lock, which covered only the text.
- **Who.** Applies to everyone who can edit, and to Panas. Viewers see the borders.
- **Different from FigJam.** FigJam shows who has selected what, but lets two people change the same element at once. Whiteboard holds it, because changes from others arrive about a second late.

#### Board list

- **What it is.** The home screen of Whiteboard: the boards on this Whiteboard that you have access to.
- **How you use it.** Open Whiteboard. Click a board to open it. One list, latest edited first. A filter at the top narrows it to "All", "Mine", "Shared with me" or one Group; its menu opens under it, with a line between the first three and the Groups, and the count under "Boards" follows it ("2 of 18 boards"). "New board" creates an empty board; its dialog has a Group picker set to "No group". Each board's menu has rename, duplicate and delete, and, for the Owner, the Host and Admins, "Who has access", which opens the same list as on the board, so access can change without opening the board (issue #185, proposed). For a ready layout, ask your Pana (see 6.9). From an open board, "All boards" at the top of the board's name menu comes back here; so does the back button of Pana's frame.
- **Rules.** A Collaborator sees the boards they own, the boards that give them a row of their own, and the boards of the Groups they are in. The Host and Admins see every board. Each card shows your Role as a Badge; the Host's and an Admin's cards show "Owner" on boards they created and no Badge on the others. Creating a board makes you its Owner. Duplicate copies the content, not the people, and the copy has "No group" (proposed). Boards hosted by other people are in their shared Whiteboard in your sidebar, not in this list. Redesigned 10 Dec 2026.
- **Who.** Everyone sees their boards and creates boards. The Owner, the Host and Admins rename, duplicate and delete. A person with no boards sees the empty-board hint. "New board" is the one button at the top; "Trash" is in a "More" menu beside it, and so is "People" for the Host only (9 Dec 2026, #135; People Host-only since 10 Dec 2026).

#### Board cards

- **What it is.** Each board in the board list is a Board card that helps you find it without opening it: a big picture of the board (its Thumbnail), its name, when it last changed, who it is shared with, and your role. Added 9 Dec 2026 from the Whiteboard retro (issues #100 and #105, spec #109, plan step 16). Since 10 Dec 2026 (spec #171, from Camila's design review) the list is a grid of Board cards with big Thumbnails that stay fresh, like FigJam's file browser.
- **How you use it.** Look at the list. The cards fill the width: three per row on a computer (the list is about 960 px wide), two in a narrower frame, one on a phone. Each card at least about 260 px wide; the grid has no fixed breakpoints. The Thumbnail shows the whole board, fitted, always in the light theme. Hover the avatars to see who has the board. To fix a Thumbnail by hand, choose "Refresh thumbnail" in the card's menu.
- **Rules.**
  - **The grid.** The header ("Boards", the count, the filter, "New board" and More) is as wide as the grid. Boards are latest edited first. The empty-board hint stays narrow and centred, as before.
  - **The card.** Top to bottom: the Thumbnail, full width, 16:9; the board's name on one line, cut with "…" when long (hover shows it in full, and a screen reader hears it all), with the card's menu (⋯) on the same line; "Edited 2 hours ago"; the avatars and your role Badge. No card says who hosts it: "Hosted by …" is gone (10 Dec 2026). At rest a card has only a thin border, no shadow; with a mouse, a card lifts slightly (the smallest shadow) and tints on hover. While the list loads, Skeletons have the card's shape: a block where the Thumbnail goes and two lines.
  - **The Thumbnail.** The drawing of the whole board (the default Page, once Pages exist), made by a browser and kept on the host. It belongs to one Board version: once the board changes after it, it is out of date until it is drawn again. A board with no Thumbnail shows the board icon on a light surface; a board with no Elements also says "Empty board". While a Thumbnail loads, or is drawn again, a Skeleton. In the dark theme the Thumbnail has a thin border, because it is always light. The list shows first, as fast as before; the Thumbnails come after it. Voting results are never drawn on it.
  - **When it is drawn.** By itself, when an Editor who changed the board leaves it, closes the tab, or stays idle on it for 15 seconds; nothing is drawn when the board has not changed since the stored Thumbnail, and looking only, a Viewer, a phone or Pana from chat never draw one. And with "Refresh thumbnail", for the Owner, the Host and Admins, never on a phone. An empty board clears the Thumbnail. Duplicate copies the Thumbnail, Trash keeps it, and the final delete removes it.
  - **The list heals itself.** When someone who can edit (an Editor, the Owner, an Admin or the Host) opens the list on a computer, it draws again up to 3 out-of-date Thumbnails, latest boards first, one after another, with a Skeleton on each card while it is drawn. A Thumbnail is out of date when the board has Elements and it has none, it belongs to an older Board version, or it is smaller than the current size. A board drawn in this tab in the last minute is skipped, and an empty board needs none. So a board built by Pana from chat, or left by an Editor who closed the tab, gets its Thumbnail the next time someone who can edit opens the list. Opening a board or leaving the list stops it; the rest waits for the next visit. A failed drawing puts back the old Thumbnail or the placeholder and is tried again on the next visit. A Viewer's list and a phone never draw.
  - **Who it is shared with.** Up to three avatars of the board's other Members, then "+N": the Owner first, then Editors, then Viewers. You are left out, and so are the Host and Admins who have no row. Someone with access only through the board's Group counts as a Member here. Each avatar is the person's initial, white, in their own colour (see "Who is here"). One hover on the avatars says "Shared with Ana, Dana and Ben", and after three names "and 4 more". A board shared with nobody else shows no avatars. A screen reader hears the same names in the card's label.
  - **Phones.** One card per row, with the Thumbnail and the avatars, and no menu. A phone never draws a Thumbnail.
- **Who.** Everyone sees the cards. The Owner, the Host and Admins refresh the Thumbnail by hand; anyone who can edit a board heals it by opening the list on a computer.
- **Different from FigJam.** In FigJam you can pick a frame as a file's thumbnail; in Whiteboard the picture is always the whole board.

#### Trash

- **What it is.** Where deleted boards wait for 15 days before they are gone for good.
- **How you use it.** Delete a board from its menu and confirm. Right after, a message offers "Undo". To bring it back later, open "Trash" in the board list and click "Restore". Trash shows how many days each board has left. Once they are over, the board can no longer be restored.
- **Rules.** The Owner of a board, the Host or an Admin can delete it and restore it. Trash shows each person the boards they can restore: their own, and every board for the Host and Admins. A board in Trash cannot be opened. After 15 days it is deleted for good, with no way back.
- **Who.** Owner, Host, Admin.
- **Different from FigJam.** FigJam keeps deleted files for 30 days. Whiteboard keeps them for 15.

#### Autosave

- **What it is.** Every change is stored as you make it.
- **Rules.** If a change cannot be saved, it stays on your screen with a small "Not saved, retrying" mark, and Whiteboard keeps trying. Nothing disappears without a message. If the host's Pana cannot be reached, a banner says so and your changes wait in your browser until it is back (proposed).

#### Who has access

- **What it is.** “Share” shows the board name and who has access to this board (#199). Open it from “Members” on the board or “Who has access” on the board card.
- **Who.** On a computer, anyone on the board can search the list. The Owner, the Host and Admins can also open it from the card and change access. The board's panel is read-only while voting.
- **Who appears.** The Owner comes first in a fixed row, with no heading. The Host comes next, always, in a fixed row marked “Host” and “Can view and edit every board”, so everyone sees who else can open the board (issue #205). When the Host owns the board, they appear once, as Owner. Admin powers alone add no rows. “Direct access” lists people given their own Role on this board. “Group access” lists everyone else who gets access through the board's Group. Each person appears once. Someone in both lists appears under direct access with the Group name and a note that their direct Role applies.
- **Long lists.** Both sections show counts and can collapse independently. Direct access starts open and Group access starts closed. An open section shows the first five people, with “Show all” and “Show fewer” inside longer lists. Search includes the Owner and everyone in both sections, even when closed. Clearing the search restores the previous view. Both name fields ignore case and accents.
- **Add a person.** Pick a name, choose “can edit” (the default) or “can view”, then click Add. This stays inline above the list. The picker offers People first, then live connections in the Host's Circle who have an email. It shows names only. A person who has yet to join shows “Hasn't opened Whiteboard”. If the Circle is unavailable, the picker explains why it only shows People. If a name is missing, the picker explains how the Host can help.
- **Change a Role.** Only Direct access rows have a Role menu. Group access always grants “can edit”, so the list omits the Role beside each name. Use Add to give a Group member a direct Role on this board. Removing a direct Role restores Group access when it still applies. Otherwise the menu offers “Remove access”. Undo restores the previous direct Role. Nobody can remove their own row or change the Owner.
- **Change the Group.** Use the menu beside “Group access” to link, replace or unlink one Group. Review who gains or loses Group access and confirm in the same panel. Direct Roles stay in place. The Group always gets “can edit”. Changes take effect on the next sync. Anyone left without access leaves the board.

#### People

- **What it is.** The Host's own dialog for the trick: the people Whiteboard knows, who is an Admin, and the Groups. Only the Host sees it. Redesigned 10 Dec 2026.
- **How you use it.** The Host opens "People" from the More menu in the board list. At the top, three short steps say how someone new gets in: "1. Connect with them in your Circle in Pana. 2. Share Whiteboard with them: use the share button of this frame, or ask Pana in chat. 3. They appear here when they open Whiteboard, or when someone picks them for a board or a Group." The first row is the Host: their name, a Badge "Host · you", the line "Others see this name on boards.", and only Rename in the row's menu. With no name yet, the row says "Add your name". Each other row shows a name, the email under it in small text, the Groups the person is in as Badges, and a Badge "Admin" for an Admin. A person who has not opened Whiteboard yet has a Badge "Hasn't opened Whiteboard". The row's menu has rename, "Make Admin" or "Remove Admin", and "Remove from Whiteboard". Rename turns the row itself into a name field with Save and Cancel. "Remove from Whiteboard" asks in the same dialog: the question takes the list's place, with Cancel and the red button, and Cancel, the back arrow or Escape go back to the list. A "Groups" button changes the same dialog to the Groups view. The dialog has one header row: the current view's title ("People", "Groups", a Group's name, "Add people to …", or the question), with a back arrow after the first view. It keeps one height whatever the view holds. There is never a dialog on top of the People dialog (checked again after the 0.16.0 UAT, issue #184), and messages such as "Group created" show at the top of the dialog, not behind it.
- **Rules.** A person joins People on their first visit, linked to their Pana user, or earlier when someone picks them from the Circle; they are linked on their first visit. Nobody is asked for a name. A person who joins on their first visit gets their name from the Host's Circle, found by their email; if the Circle has no name for them or cannot be read, the name is made from the part of the email before the "@". A name the person already has is never replaced. Each person is known by their Pana user. The email is only a hidden key for the first visit. If that email's person is already linked to another Pana user, the visit is refused with "Ask the Host". "Remove from Whiteboard" asks first, and the question says how many boards move to the Host, Trash included: "They own 3 boards; you become their Owner.", or "They own no boards." (issue #185, proposed). Then it takes the person off every board and out of every Group, and makes the Host the Owner of their boards. Adding someone to People does not share Whiteboard with them in Pana.
- **Who.** The Host only. Everyone else sees people only in the picker in "Who has access".
- **Different from FigJam.** FigJam invites by email and has an organisation admin with seats. Whiteboard uses Pana users: no emails are typed and there are no seats.
- **Depends on.** Reading the Host's Circle (section 11, item 14). If it fails, people join People only on their first visit.

#### Groups

- **What it is.** Named sets of people on the Host's Pana. A board can belong to one Group; everyone in that Group then has access to it. A Group has no managers and no powers of its own. Redesigned 10 Dec 2026.
- **How you use it.** The Host opens People, then "Groups". The view lists the Groups, each with its name, its avatar group ("Juan +5") and how many people and boards it has ("2 people · 4 boards", Trash included), so the Host knows before a delete what it touches. "New Group" asks for a name at the bottom of the view; Create with no name says "Type a name.". After Create, the new Group opens straight away, with "Add people" ready (focused), since that is always the next step. Opening a Group shows its people. "Add people" picks people from People and the Host's Circle with checkboxes; the button says how many are ticked ("Add 2") and stays disabled at zero. Each row has "Remove from Group". The board count, opening the new Group and "Add 2" came from the UAT (issue #185, proposed). The Group's menu has rename, which turns the Group's own row into a name field, and delete. Delete and "Remove from Group" ask in the same dialog, like "Remove from Whiteboard".
- **Rules.** A Group name is 1 to 60 characters and unique on the Host's Pana, ignoring case (proposed). A person can be in many Groups. Adding a person to a Group gives them access to every board of the Group at once, with the Role each board gives the Group; taking them out removes the access that came only through the Group. Deleting a Group asks first and says how many boards will lose its access; its boards become "No group". Limits (proposed): 50 Groups per Host, 200 people per Group.
- **Who.** The Host only. Any Collaborator can put their own board in any Group from "Who has access" or the New board dialog.
- **Different from FigJam.** FigJam has teams inside an organisation, each with its own files and members, and paid seats. Whiteboard's Groups live on the one Host, with no seats and no team files: a Group only gives access to the boards that pick it.

### 6.8 Output

The MVP has no templates. Built-in templates, your own templates and inserting a template moved to Phase 2 on 7 Dec 2026 (see 7.7): Pana makes any layout on request (see 6.9), and you reuse your own boards by duplicating them or by copying between boards (see 6.1).

#### PNG export

- **What it is.** A picture of the board, to send or keep as a record.
- **How you use it.** Click "Export" and choose: whole board, current selection, or one section. Switch on "2× size" for a sharper picture. The PNG downloads to your computer.
- **Rules.** The picture is made in your browser. A very large board may be too big for one picture; then Whiteboard makes it smaller to fit and says so.
- **Who.** Editor.
- **Different from FigJam.** No PDF in the MVP. A PDF breaks a wide board into small pages; PDF comes in Phase 2.

### 6.9 Pana from chat

- **What it is.** Your Pana can do on a board everything you can do there, when you ask in chat or on a schedule. This is Whiteboard's answer to FigJam's AI. There are no AI buttons inside the board.
- **How you use it.** Write to your Pana in plain words. For example:
  - "Make a retro board for Friday and invite the team." Pana creates the board with its sections and adds the members.
  - "Set up a brainstorm on this board." Pana adds the brainstorm layout where there is room.
  - "Put the decisions from ticket ARE-2534 on the board." Pana reads the ticket with its own tools and adds one sticky per decision in a section.
  - "Group these stickies by theme." Pana moves them into themed sections.
  - "Summarise the retro and draft action items." Pana answers in chat and adds an "Actions" section.
  - "Every Sunday night, prepare the weekly area board." A Pana routine copies last week's board, clears the stickies and carries over what is still open.
  - "Draw the onboarding flow." Pana draws shapes and arrows from a description.
  - "Start a vote on which ideas go first, 3 votes each." Pana starts a round (see 6.14). Later: "Which three won? Put them in a 'Next' section."
- **Rules.**
  - **Pana acts as you.** It has your role on that board and nothing more. If you are a viewer, it can only read and summarise. It creates boards as you, with "No group" unless you name one, and adds only people from People. As the Host or an Admin, it can read and change every board as you can. It is not a member of the board.
  - **Pana asks before deleting.** It tells you in chat what it would delete and waits for your yes.
  - **Pana does not need to place things itself.** It can say which section new items go in, or leave it out; Whiteboard lays them out in a neat grid inside that section, below what is already there, growing it if needed, or beside the board's content. It can move existing items into a section the same way, which is how it groups stickies.
  - **Changes land all at once.** What Pana adds appears in one step. Everyone sees it about one second later, with a soft glow on the new items that fades after about 2 seconds. To take it back, ask your Pana to undo its last change: it remembers what it added and removes it in one step, without asking again.
  - **Its changes are labelled.** "Who is here" and the author name show "<person>'s Pana" (best effort: a Pana that does not label its changes shows as its person, with the same rights).
  - **It answers in chat** with a short summary of what it did and a card that opens the board at the right place.
  - **"Done" means done.** Whiteboard accepts or refuses each change on its own, and says why it refused one. Before it answers, Pana reads what was refused, fixes its own mistakes (a wrong type name, a wrong colour) and sends those again. It never says a request is done while part of it is still refused: it says what landed, what did not, and why. Built in spec #183 (10 Dec 2026), after a Pana on the host said a flowchart was built while half of it had been refused; scenario B9 on the host is still to run.
  - **Flows read left to right.** When Pana draws a flow, the steps sit in one row with straight arrows between them. A branch that goes back to an earlier step (a "No") runs below the row, from the bottom of the decision to the bottom of that step, so it never crosses the steps in between and its label sits below the row. Built in spec #183 (`SKILL.md`'s flow example).
  - **It respects the board.** It skips locked elements and elements someone has selected, and says so.
  - **Two recipes.** For a retro and a brainstorm, Pana follows a fixed layout kept in its skill doc, in English and Spanish, so those two boards come out the same every time. Any other layout comes from what you ask for in your own words. These recipes are not templates: there is no picker and nothing stored in Whiteboard.
  - **It does not vote.** A vote is a person's opinion. Pana can start or end a round, if your role allows, and read the results once a round has ended (see 6.14).
  - **Other people's Panas can join the same way.** If Ramírez is an editor on your board, his Pana (Spock) can work on it from Ramírez's chat or routines, as Ramírez.
  - **Integrations come from Pana.** Whiteboard has none of its own. Pana brings content from its other tools and puts it on the board as stickies, text or tables.
- **Who.** Anyone, within their own role.

### 6.10 Smooth to use

The meeting of 4 Dec made this a requirement: Whiteboard must feel smooth, not like a slow web page. The first build step measures these on the real host. Done when:

- **Your own actions show instantly.** Creating, moving and typing appear right away and save in the background. You never wait for the server to see your own change.
- **Other people's changes** appear within about 1 second.
- **Opening a board** with 500 elements takes under 2 seconds.
- **Pan and zoom** stay smooth, about 60 frames per second, with 1,000 elements on a normal laptop.
- **Every window size works:** Pana's half-screen panel, Pana's "Expand" view, and a full browser width.
- **Failures are never silent.** A change that could not be saved stays on screen with "Not saved, retrying".

### 6.11 Phones

- **What it is.** On a phone you can look at a board, not change it.
- **How you use it.** Open Whiteboard on your phone. Whiteboard shows the phone view by itself when it detects a touch screen without a mouse. A banner says "Best on a computer".
- **What you can do.** Open the board list and a board, pan with one or two fingers, pinch to zoom, use "Fit", and open links.
- **Opening a board.** A board opens where its text can be read: never below 50%. If the whole board fits at 50% or closer, it opens fitted, as on a computer. If not, it opens at 50% on the top-left part of the board, and you pinch out or press "Fit" to see the rest.
- **What you cannot do.** Anything that changes the board. The board list offers no changes either: no "New board", no Trash, no People, and no rename, duplicate or delete on a card. A person with no boards is told to open Whiteboard on a computer to make one. The full phone view comes in Phase 2.
- **Rules.** A tablet with a mouse or trackpad gets the full editor.

### 6.12 Languages, themes and access for everyone

- **Languages.** The whole interface is in English, Spanish and Portuguese (Portuguese since 9 Dec 2026, #135). Each person sees their own language: their Pana sets it the first time, from the language they chat in most, and changes it when they ask. Until a Pana sets it, Whiteboard follows the browser, then English. There is no language picker in Whiteboard. Board content is not translated.
- **Themes.** Light and dark, following Pana.
- **Keyboard.** The toolbar and every dialog can be reached and used with the keyboard alone.
- **Contrast.** Every preset colour for stickies, shapes and sections is checked for contrast with its text in both themes. In the dark theme, stickies are drawn a little stronger than the design system's tints, so close colours such as cyan, teal and green stay apart, and each colour swatch shows its colour's name on hover (issue #43).

### 6.13 Easy to start

Ramírez's board of 4 Dec lists "anti intuitivo" as one of FigJam's problems. Whiteboard answers it with three small helps. Juan chose all three on 4 Dec 2026.

#### Hint on an empty board

- **What it is.** A short hint in the middle of a new, empty board.
- **How you use it.** It shows by itself. It says, for example: "Press S for a sticky. Hold Space and drag to move around. Or ask your Pana to fill this board."
- **Rules.** It disappears as soon as the board has one element, and comes back if the board is empty again. Viewers see a shorter text without the tools. Keys show as a capital letter in a key cap, the same in the hint, the tips, the shortcuts panel and the tool tooltips (issue #45).
- **Who.** Everyone.

#### Shortcuts panel

- **What it is.** A list of every tool and every key, in one place.
- **How you use it.** Click the "?" button next to the zoom control, or press the "?" key. Close it with Escape.
- **Rules.** It lists only what your role can use. It follows your Pana language.
- **Who.** Everyone.

#### First-use tips

- **What it is.** Three short tips the first time a person opens a board: how to add a sticky, how to move around, and how to ask Pana for help.
- **How you use it.** Read a tip and click "Next", or "Got it" to close them all.
- **Rules.** Each tip shows once per person. A tip counts as seen as soon as it shows, whatever you do with it next; "Got it" closes the rest and counts them as seen too. Each tip is remembered by itself, so a Viewer who later can edit gets the two editor tips, once. It is remembered in the browser, so a new browser shows them once more (spec #178). They never show on a phone.
- **Who.** Everyone. Viewers get only the "move around" tip.
- **Different from FigJam.** FigJam shows similar tips. Ours are fewer and point at Pana.

### 6.14 Voting

Moved from Phase 2 into the MVP on 7 Dec 2026. In the FigJam design review Camila called it core: voting is what the team uses FigJam for most, and what makes it work is that nobody sees who voted for what.

#### Voting round

- **What it is.** A round in which everyone on the board places a few votes on the ideas they prefer. Votes stay hidden until the round ends; then the totals show.
- **How you use it.** Click "Vote" in the toolbar. The "Start a vote" dialog is ready as it opens: click "Start vote" and the round starts with 3 votes each and 3 minutes. If you want, type a question (the field is optional and only shows "Which ideas first?" as a placeholder), change the votes each with a − n + stepper, and pick the time limit with the same time picker the board timer uses: a clock such as "3:00" with − and +, and the choices No limit, 1, 3, 5 and 10 min. One short line says "Votes are secret until the vote ends." and a "Past votes (3)" link opens the board's past votes. Everyone on the board enters voting mode and stays in it until the round ends. The round ends by itself when the time is up or everyone has voted; the person who started it can finish it earlier with "End for all". Changed 15 Dec 2026 (#209, #211, #212): before, the question was required, the votes and minutes were plain number fields with long helper lines, and a "Time limit" switch hid the minutes.
- **Rules.**
  - **One round at a time per board.** While a round runs, the "Vote" button shows a small dot and its tooltip says "A vote is running". Its label stays "Vote", so the toolbar does not move. Other boards are not affected.
  - **The board is read-only while a round runs** (#169, 10 Dec 2026). Nobody changes it: not the starter, the Owner, the Host, an Admin or a Pana. People can only place and take back votes. The editing tools stay where they are, greyed out, with the tooltip "Not while a vote is running"; shortcuts that would change the board (Delete, paste, undo, redo, duplicate) do nothing. Board actions are greyed out too: rename, members, Group, roles and Trash. A Pana that tries to change the board is told a vote is running and says it can do it once the vote ends; it can still read the board, and start or end a round when its person's role allows. When the round ends, everything works again.
  - **Starting while someone is typing.** For 5 seconds after "Start", Whiteboard still takes changes that people made before they learned of the round. Someone typing in a sticky has their text saved, and then enters voting mode, so nobody loses what they typed. A change that still arrives later (a very slow connection) is not saved, and a short message says so.
  - **Votes per person.** 3 unless the starter changes it, from 1 to 20.
  - **Question.** Optional, up to 200 characters. A round without one shows "Vote on the ideas" in the bar and in the results (#211, 15 Dec 2026).
  - **Time limit.** 3 minutes unless the starter changes it, from 1 to 60 minutes in steps of one minute, or "No limit". Everyone sees the time left in the voting bar, beside "End for all", in the same clock pill the board timer uses, for example "2:41" (#215, 15 Dec 2026; from #169 to then the clock sat apart, at the top right of the board). A round with no time limit shows no clock. In the last 10 seconds the clock turns to the warning colour. At zero the clock says "Time is up", the round ends by itself and the results show for everyone within a few seconds. There is no sound, because a trick cannot play one yet (see 11, fact 4). Added on 8 Dec 2026 (step 14). The time cannot be paused or extended during a round; that comes with the shared timer in Phase 2.
  - **Ending when everyone has voted** (9 Dec 2026, #135). When everyone on the board has used all their votes, the clock says "Everyone has voted · 0:10" in the warning colour and counts down (a round with no time limit shows the clock just for these 10 seconds; #169), and then the round ends by itself, timed or not. The 10 seconds let a last vote still be moved; taking a vote back stops the countdown. Someone on the phone view does not count, because they cannot vote. Someone who opens the board during those 10 seconds does not stop it.
  - **Who ends it** (#210, 15 Dec 2026). Only the person who started the round sees "End for all" in the bar; everyone else sees "Started by Juan" there instead, so nobody ends it for others by mistake thinking they finish their own turn. "End for all" asks first: "End the vote for everyone?", how many people still have votes left and their names (for example "2 of 5 people still have votes left. Camila, Marta"), and "Everyone sees the results at once.", with "Keep voting" and "End for all". If the starter is no longer on the board, the board's Owner, the Host and Admins see "End for all" too, so a round with no time limit never gets stuck. Before, the button said "End vote", and the starter, the Owner, the Host and Admins all saw it.
  - **Who votes.** Everyone on the board, viewers included. Panas do not vote.
  - **Phones.** View-only, as everywhere in the MVP. Voting on a phone comes in Phase 2.
- **Who.** Editor starts a round. The starter ends it; the Owner, the Host or an Admin only when the starter has left the board. Everyone votes.
- **Different from FigJam.** Same idea as FigJam's voting session, with a time limit too, but without voting with stamps.

#### Voting mode

- **What it is.** How the board behaves for you while a round runs.
- **How you use it.** One bar at the top holds everything about the round: the question, your votes left as hearts with "1 left" beside them (filled hearts for the votes you still have), the clock, and "End for all" for the starter or "Started by Juan" for everyone else (#215, 15 Dec 2026). Over a sticky, shape or text box you can still vote on, the pointer becomes a heart. Click it to put one of your votes on it: a heart in your colour that only you see. It looks like a sticker, with a white outline, a soft shine and a shadow, and hangs over the idea's top-right corner; it pops in with a small burst of dots, and your next hearts on the same idea fan out beside it. Taking one back shrinks it away. With "reduce motion" on, hearts appear and go without the pop (#213, 15 Dec 2026). Click the same element again to add another heart. Click one of your hearts to take that vote back: over your own heart the pointer shows that, and a tooltip says "Click to take back". Hearts are big enough to see and click at any zoom. You stay in voting mode until the round ends; there is no "Leave vote" (removed in #169). The first time you are in a round, a first-use tip says "Click an idea to give it a heart. Click your heart to take it back."; it does not show again on that device. Changed 10 Dec 2026 (#169): before, votes were dots with a small white X, the bar held the clock and a line on how to vote, and "Leave vote" took you back to editing.
- **Rules.**
  - **What can get votes.** Stickies, shapes and text boxes. Not arrows, sections or tables; clicking them does nothing and shows a short hint. Locked elements can get votes, because a vote does not change the element. Someone else's selection lock does not block a vote, because voting is not selecting.
  - **Several votes on one idea** are allowed, as long as you have votes left. With none left, a click adds nothing: a short message says "You have no votes left." and the bar says "No votes left".
  - **You can change your mind** until the round ends.
  - **In voting mode, a click votes instead of selecting.** Drag on empty board to pan; zoom works as usual. Nobody changes the board during the round (see "Voting round").
  - **Joining late.** Someone who opens the board during a round enters voting mode with all their votes.
  - **A voted element is deleted** during the round: its votes go back to the voters. Since the board is read-only, this can only happen in the first 5 seconds, from a change made before its author learned of the round.
- **Who.** Everyone on the board.

#### Results

- **What it is.** What everyone sees when a round ends.
- **How you use it.** When the round ends, each element shows its total in a small pill on its top-right corner, half outside the element. The winner, the element with the most votes, gets a green pill with a star, for example "★ 5", and a thin green border; its colour and text are left untouched, so it stays readable. When several tie for the most votes, they all win. Every other element gets a grey pill with its total. The bar says, for example, "Vote ended. Most votes: Ship the mobile view (5)", or "Vote ended. Most votes, tied: A, B (4)" with up to three ideas, and has "Results" and "Clear from board". At the same moment the "Vote results" dialog opens for everyone who was in the round (#214, 15 Dec 2026): the question; one line such as "5 people voted · 15 votes · ended by the timer at 10:24" (or "ended early at 10:22", or "ended when everyone had voted at 10:23"); and the ideas ranked by votes, each with its place, its name (the first line of its text), a bar as long as its share of the top total and its count. The winners carry "★ Most votes". The first five show, and "Show all 9 with votes" shows the rest. The dialog has two tabs, "This vote" and "Past votes · 3", and ends with "Clear from board" (for whoever can edit) and "Done". "Results" in the bar opens it again. Changed 15 Dec 2026: before, the results were only the pills and the bar's line. Changed 10 Dec 2026 (#169): before, the winner got a green wash and a thick frame, and the bar said "Winner: …". Changed 9 Dec 2026 (#135): before that, the three highest totals got a dashed green frame.
- **Rules.**
  - **Hidden while the round runs.** Nobody sees other people's votes or any running totals, so nobody follows the crowd.
  - **Names are never shown.** Nobody, not even the Owner, the Host or an Admin, sees in Whiteboard who voted for what. Whiteboard stores each vote with its voter, to count votes left and to stop double counting. As with everything on the board, the Host could read that from the Host's Pana (see 3).
  - **Results stay on the board** until someone who can edit clears them, or a new round starts. Clearing only takes them off the board: the round stays in "Past votes". Undo does not touch votes.
  - **A PNG export** taken after the round shows the totals, without the winner's green border and star (0.15.5).
  - **Pana** can read the results once the round has ended, for example to put the winners in a section (see 6.9).
- **Who.** Everyone sees the results. Editor clears them.
- **Different from FigJam.** FigJam can show who voted for what; that is in Phase 2.

#### Past votes

- **What it is.** Every vote that ended on the board, kept with its results, so a round is never lost (#216, 15 Dec 2026; moved from Phase 2 into the MVP by Juan on 15 Dec 2026, after Camila lost a round in testing).
- **How you use it.** The "Past votes" tab of the "Vote results" dialog, or the "Past votes (3)" link in "Start a vote", lists every vote on the board, newest first: when it ended ("Today, 10:21", "Tue 9 Dec, 16:02"), the question, the idea with most votes with its count (", tied with …" on a tie), and "5 people · 15 votes". Click one to see its full results, read-only, in the same ranked list as "This vote", with a back arrow to the list. "Show on board" puts its totals and winners back on the elements that still exist, in place of whatever results were there; "Done" closes.
- **Rules.**
  - **Only ended rounds.** A running round is not listed until it ends.
  - **Names are never shown,** as in "Results": only totals.
  - **Deleted ideas do not count.** A past vote shows totals on the elements that still exist, the same rule as for the current results. An element brought back from Trash shows its votes again.
  - **The last 50 votes** of a board are kept; when a new round would make 51, the oldest goes, with its votes.
  - **Not while a round runs.** "Show on board" is greyed out while a round runs.
  - **Duplicating a board** does not copy its past votes.
- **Who.** Everyone on the board sees past votes. Editor uses "Show on board".

## 7. Phase 2: daily use

These are planned after the MVP. Each is described briefly. Details will be settled when the phase starts.

### 7.1 Canvas and arranging

| Feature | What it will do |
|---|---|
| Align | Line up a selection: left, centre, right, top, middle, bottom. |
| Tidy up | Arrange three or more selected elements into an even grid in one click. |
| Spacing and swap handles | After tidy up, drag a line to change the spacing, or drag an item to swap places. |
| Group and ungroup elements | Make several elements behave as one. Ctrl or Cmd plus G. FigJam's name; it has nothing to do with Groups of people (section 3). |
| Find and replace | Search all text on the board, jump between results, replace one or all. |
| Rotate and flip | Rotate in 15-degree steps; flip left-right or up-down. Stickies do not rotate. |
| Pages | Several boards inside one board file, with a page list. |
| Version history | Automatic snapshots of a board, with view and restore. Depends on how much storage a trick may use. |
| Quick actions | A command box: type "sticky" or "export" and press Enter. Uses the design system's CommandPalette. |
| Folders | Group boards in folders in the board list. |
| Copy between hosts | Copy on a board of one host and paste on a board of another host. |
| One list of own and shared boards | Your own Whiteboard's board list also shows the boards other hosts shared with you, marked with the host's name. Asked for on Ramírez's board. Only for people who have Whiteboard installed. Depends on a test of the share route (section 11, item 13). |

### 7.2 Stickies, shapes and text

| Feature | What it will do |
|---|---|
| Mentions | Type @ and a name inside a text. The person is told. Depends on how a trick can notify a person. |
| Corner-drag scaling | Dragging a sticky's corner makes the note and its text smaller or larger. |
| Shape library | Flowchart shapes (rounded box, parallelogram, cylinder, document and more) and extra basic shapes (triangle, star, plus, arrows, speech bubble). |
| Change shape type | Switch a placed shape to another type, keeping its text. |
| Any colour | A colour picker and hex code next to the palette, with see-through fills. |
| Dashed border | Solid or dashed outline on shapes. |
| More text formatting | Strikethrough, text colour, left, centre and right alignment, a choice of fonts, exact font sizes. |
| Markdown shortcuts | Typing `**bold**`, `- item` or `# title` formats as you type. |
| Code blocks | A box for code with syntax colours. |

### 7.3 Arrows and drawing

| Feature | What it will do |
|---|---|
| Pen | Freehand drawing in a few palette colours and two widths. Each stroke is smoothed. |
| Highlighter | A wide, see-through pen that goes over content without hiding it. |
| Eraser | A tool that removes a whole pen or highlighter stroke when it touches it. |
| End-point styles | Choose each end of an arrow: none, arrow, triangle, circle, diamond. |
| Line styles | Dashed and thick arrows; curved arrows. |
| Editable bends | Drag the bends of an elbow arrow; double-click to reset the route. |
| Drag an arrow out of a shape | Drag from a shape's side to draw an arrow, and drop on empty board to add a new shape there. |
| Colour dropper | Pick a colour from anything on the board. |

### 7.4 Sections

| Feature | What it will do |
|---|---|
| Sections that remember their contents | An element dropped in a section belongs to it until it is dragged out. |
| Sections inside sections | A section can hold other sections. |
| Hide and reveal | Keep a section's contents out of sight until it is revealed. Hidden contents are not sent to the people who cannot see them. |
| Link to a section | Copy a link that opens the board at that section. Pana confirmed a trick can read such a link. |
| Lock background only | Lock a section's frame but leave its contents free. |
| Remove a section, keep its contents | Delete only the frame. |
| Image as section background | Needs images first. |

### 7.5 Working together and presenting

| Feature | What it will do |
|---|---|
| Cursors with names | Each person's pointer on the board, in their colour, with their name, moving smoothly between updates. |
| Hide other cursors | A switch that hides everyone else's cursors on your screen, useful when sharing your screen. |
| Comments | Pin a comment to a point or an element. Replies form a thread. Tag a person. Resolve when done. A side list shows all comments. Viewers can comment. |
| Cursor chat | Press `/` and type; the words follow your cursor for a few seconds and are not kept. |
| Emoji reactions | Click an emoji and it floats up and fades for everyone. Viewers can use it. |
| Fullscreen | The board fills the whole screen. Depends on whether a trick may go fullscreen; Pana's "Expand" covers the MVP. |
| Present | Share your view so that others follow it, about 1.2 seconds behind. |
| Follow a person | Watch the board through someone else's eyes by clicking their avatar. |
| Ask someone to present | Invite another person to take over presenting. |
| Laser pointer | A glowing trail that follows the presenter's pointer and fades. |

### 7.6 Workshop tools

| Feature | What it will do |
|---|---|
| Shared timer | One countdown per board (#200). Any Member, including Viewers and people on phones, can start it for 1 to 60 minutes (default 3), pause, resume, add a minute up to 60 minutes left, or end it. The header shows the time left, then “Time is up” until the next start. Since 15 Dec 2026 (#215) it is the same timer as a vote's: the same time picker (a “5:00” clock with − and +, and 1, 3, 5 and 10 min) and the same clock pill; the vote's pill sits in the vote bar. A voting round still has its own time limit (6.14), so a board timer and a vote clock can run at once. |
| Stamps | Small marks on anything: thumbs up, thumbs down, star, question mark, check, your initial. |
| Emoji stamps | Any emoji as a stamp, plus recent ones. |
| Vote with any stamp | Voters choose which stamp marks their votes. |
| Stamp sizes | Hold to make a stamp bigger. |
| Voting results | Show who voted for what after the reveal. The basic round and past votes are in the MVP (6.14). |
| A facilitator role | Only if the workshop tools need someone who controls them. To be decided with this phase. |

### 7.7 Templates and output

| Feature | What it will do |
|---|---|
| Built-in templates and a template picker | Blank, Brainstorm and Retro offered under "New board". Moved out of the MVP on 7 Dec 2026: Pana makes boards on request. |
| Your own templates | Select some elements, or the whole board, and "Save as template". It then appears in the picker. Kept on the host's Pana. |
| Insert a template onto a board | Add a template to a board that already has content, where you click. |
| PDF export | One page per section, for sending a session record. |
| JPG export | A picture of the board in JPG. |
| Stickies to CSV | One row per sticky: its text and its author. |
| Template search and categories | Find a template by name or by kind of session. |
| More built-in templates | Meeting agenda, four corners, SWOT, check-in, icebreakers and others the team asks for. Until then, Pana makes them on request. |

### 7.8 Richer content

| Feature | What it will do | Depends on |
|---|---|---|
| Images | Paste, drop or pick an image. Crop it, resize it, add alt text. | Whether a trick can store and serve image files, and the size limits |
| More for tables | Cell colour, merged cells, moving rows and columns, paste from a spreadsheet, CSV import and export, a switch to turn the header row off. | Nothing new |
| Mind maps | A root node with "add child" and "add sibling" buttons; branches arrange themselves. | Nothing new |
| Link preview cards | Pasting a web address makes a card with the page's title, description and picture. It opens in a new tab. | Whether a trick's back end can fetch outside pages |

### 7.9 Devices and access for everyone

| Feature | What it will do |
|---|---|
| Full phone view | Add and edit stickies, change their colour, and later vote, stamp and follow, on a phone. |
| Tablet editing | The full editor with touch on a tablet. |
| Finger and stylus drawing | Pen and highlighter with a finger or a stylus. |
| Touch undo and redo | Two-finger tap to undo, three-finger tap to redo. |
| Screen reader support | Board content can be read and moved through with a screen reader. |
| Keyboard-only creation | Create a sticky and its neighbours without a mouse. |

## 8. Phase 3: moving over from FigJam

Whiteboard does not connect to the Figma API, does not read FigJam's own `.jam` files and has no FigJam plugin. Juan decided this on 4 Dec 2026. Moving a board over uses files that FigJam exports officially, and Pana does the work. Phase 3 is the set of aids that make this quick, so that the subscription can be cancelled.

| Aid | What it will do |
|---|---|
| Import a CSV or a list as stickies | Inside Whiteboard: paste several lines of text, or pick a CSV of stickies exported from FigJam, and get one sticky per line, laid out in a grid (proposed). |
| Pana rebuilds a FigJam board | Export the board from FigJam as a PDF, and if you want exact text, also its stickies and tables as CSV (Select, then Export selection). Give the files to your Pana in chat. Pana reads the PDF for the layout (sections, which sticky is where, colours, shapes, arrows) and the CSV for the exact text, and builds the board. A PNG works instead of the PDF, with less reliable text. |
| Templates for our common boards | The team's recurring FigJam boards are rebuilt once as Whiteboard templates, by Pana from their PDF. |
| A moving-over checklist | A short list per person: which boards to keep, which to rebuild, which to export to PDF as an archive and leave behind. |

- **Before we promise it:** Pana is tested on two of the team's real FigJam boards, one workshop and one flow, to see how much it rebuilds correctly.
- **What will not move:** images (until Phase 2), comments, vote results, stamps, who wrote what, and exact positions. Arrows are rebuilt as a best guess. Old boards that are only needed as a record are exported from FigJam to PDF before the subscription ends.

## 9. Not planned

| Feature | Why not |
|---|---|
| Reading FigJam's `.jam` files ("Save local copy") or FigJam data copied to the clipboard | Figma says the format is private and may change, and its terms forbid reverse engineering it. Open-source readers do not handle stickies, arrows or tables. Decided on 4 Dec 2026. |
| Any Figma API connection, and a FigJam plugin that exports boards | Decided on 4 Dec 2026. Import goes through Pana from PDF and CSV instead. |
| Copying FigJam's look or design tokens | Whiteboard uses the Pana design system only. Decided on 4 Dec 2026. |
| Public links, open sessions, anonymous visitors, password links | Pana has no public route. Collaborators need their own Pana. This is an ask to the platform team, not something the trick can do. |
| Audio chat and live captions | Needs a live connection that Pana does not offer to tricks. People are in a call anyway. |
| Timer music and volume control | Decoration. Sound from a trick is also untested. |
| Video and GIF files on the board | Heavy files, little use in our workshops. |
| PDF files placed on the board | Same. A PDF's content can be linked instead. |
| Live embeds: YouTube, Google Docs, Figma files, Miro, Spotify and others | Each needs a third-party frame inside the trick's frame. A link preview card in Phase 2 covers the need. |
| Stickers, washi tape | Decoration only. |
| Widgets and plugins | A whole extension platform, larger than the whiteboard itself. |
| Figma component libraries, copy and paste with Figma Design | Tied to Figma. |
| High-fives, Bitmoji avatars | Play features. |
| Spell-check dictionary | The browser's own spell check is enough. |
| AI buttons inside the board, AI image tools | Pana is the agent. AI work is asked for in chat. |
| Community templates and publishing | Whiteboard is internal. |
| Integrations built into Whiteboard: Meet, Zoom, Teams, Slack, Jira, Asana, GitHub | Pana brings content from its own tools onto the board, and passes results to other tools from chat. |
| Embed a board in another site | No public route. |
| Billing, seats, admin controls | Not a product to sell. |
| Desktop app, separate mobile app | Whiteboard lives inside Pana. |
| SVG export, Mermaid paste | Little use. "Draw a flow" through Pana covers the second. (proposed) |

## 10. Master list: every FigJam feature and its phase

This is the full inventory from the six tutorial videos and from Figma's help pages, read on 4 Dec 2026. "No" means not planned. A dagger (†) means the writer placed the item; Juan did not decide it in the session.

### Canvas and navigation

| FigJam feature | Phase |
|---|---|
| Infinite board with dot grid | MVP |
| Bottom toolbar | MVP |
| Select tool, box select, Shift-click, select all | MVP |
| Hand tool, Space-drag, scroll and trackpad pan | MVP |
| Zoom: wheel, pinch, buttons, percentage | MVP |
| Zoom to fit | MVP |
| Zoom to selection | 2 † |
| Recenter button | MVP |
| Move, nudge with arrow keys | MVP |
| Resize, with Shift for proportions | MVP |
| Resize from the centre with Alt (Option) | MVP (issue #178) |
| Alignment guides and snapping on move and resize | MVP (PR #208) |
| Delete | MVP |
| Copy, paste, duplicate, Alt-drag | MVP |
| Undo and redo | MVP |
| Layer order: bring to front, send to back | MVP |
| Keyboard shortcuts | MVP |
| Autosave | MVP |
| Align | 2 |
| Tidy up | 2 |
| Adjust spacing and swap after tidy up | 2 |
| Group and ungroup elements | 2 |
| Rotate, flip | 2 |
| Find and replace | 2 |
| Pages, move to page, link to page | 2 |
| Quick actions | 2 |
| Version history, named versions, restore | 2 |
| Show or hide other people's cursors | 2 |
| Preferences (right-click pan, wheel zoom) | 2 † |
| Copy and paste across files | MVP within one host; 2 across hosts |
| Copy and paste across devices | No † |
| Shortcuts help panel | MVP |
| Zoom to fit with Shift plus 1 | MVP |
| Hint on an empty board | MVP (ours) |
| First-use tips | MVP |

### Sticky notes

| FigJam feature | Phase |
|---|---|
| Create a sticky, type at once | MVP |
| Preset colours, last colour remembered | MVP |
| Square and wide formats | MVP |
| Height grows with text | MVP |
| Author name and toggle | MVP |
| Quick-add neighbour joined by an arrow (hover plus, Ctrl or Cmd plus Enter) | MVP |
| Bold, bullets, links in stickies | MVP |
| Stamps attach to stickies | 2 |
| Bulk recolour of a selection | MVP † |
| Numbered lists in stickies | MVP |
| Strikethrough in stickies | 2 |
| Mentions in a sticky | 2 |
| Corner-drag scales note and text | 2 |
| Highlighter strokes attach to stickies | 2 |
| Table to stickies | 2 † |
| Random colour on opening a file | No † |

### Shapes

| FigJam feature | Phase |
|---|---|
| Square, ellipse, diamond | MVP |
| Text inside shapes | MVP |
| Palette fill, no fill | MVP |
| Free resize, text size unchanged | MVP |
| Quick-add connected shape | MVP (issue #178; was 2) |
| Other basic shapes (triangle, rounded rectangle, pentagon, octagon, plus, arrows, chevron, star, speech bubble) | 2 |
| Flowchart shapes (16) | 2 |
| Change shape type | 2 |
| Custom colour, hex, opacity | 2 |
| Dashed outline | 2 |
| Shapes sidebar with recents | 2 † |
| Toolbar remembers the last shape | 2 † |
| Advanced shapes (26 technical icons) | No † |
| AWS, Azure, Google Cloud, Kubernetes icon sets | No † |

### Text

| FigJam feature | Phase |
|---|---|
| Text tool, click or drag | MVP |
| Three preset sizes | MVP |
| Bold | MVP |
| Bullet list | MVP |
| Links | MVP |
| Strikethrough | 2 |
| Numbered lists | MVP |
| Indent, nested lists up to three levels | MVP |
| Left, centre, right alignment | 2 |
| Text colour | 2 |
| Four fonts | 2 |
| More sizes, custom size | 2 |
| Markdown shortcuts | 2 |
| Mentions in text | 2 |
| Code blocks | 2 |
| Emoji shortcodes (`:heart`) | 2 † |
| Italic | 2 † |
| Spell-check dictionary | No |

### Arrows and drawing

| FigJam feature | Phase |
|---|---|
| Arrow tool | MVP |
| Ends attach and follow | MVP |
| Attach dots while dragging | MVP |
| Free, unattached ends | MVP |
| Straight and elbow | MVP |
| Label on the arrow | MVP |
| Marker (pen), few colours, two widths | 2 |
| Stroke smoothing | 2 |
| Curved arrows | 2 |
| End-point styles | 2 |
| Dashed and thick lines | 2 |
| Editable bends | 2 |
| Drag an arrow out of a shape | 2 |
| Bulk restyle of arrows | 2 † |
| Highlighter | 2 |
| Eraser | 2 |
| Colour dropper | 2 |
| Shift for straight pen lines | 2 † |
| Custom team palettes | No † |
| Washi tape | No |
| Mermaid paste | No † |

### Sections

| FigJam feature | Phase |
|---|---|
| Create a section, from a drag or from a selection | MVP |
| Name | MVP |
| Contents move with it | MVP (ours: what is inside the frame when you drag it) |
| Section remembers its contents | 2 |
| Sections inside sections | 2 |
| Colour | MVP |
| Hide and reveal | 2 |
| Lock | MVP (frame only, proposed) |
| Link to a section | 2 |
| Lock background only | 2 † |
| Delete the section, keep the contents | 2 † |
| Template button on a new section | 2 † |
| Set as thumbnail | No † |
| Image as background | 2 |

### Tables, mind maps, media

| FigJam feature | Phase |
|---|---|
| Tables: create, rows, columns, cell text, add and delete, resize columns, header row look | MVP |
| Tables: cell colour, merge, move rows and columns | 2 |
| Paste from a spreadsheet, CSV import and export | 2 |
| Mind map: nodes, add child, add sibling, styles | 2 |
| Text to mind map | 2 † |
| Images: paste, drop, crop, border, alt text | 2 |
| Link preview card | 2 |
| GIF, video | No |
| PDF on the board | No |
| Live embeds (video, docs, Figma, music, maps) | No |
| AI image tools | No |

### Stamps, reactions, comments

| FigJam feature | Phase |
|---|---|
| Stamps: thumbs up, thumbs down, star, question | 2 |
| Check stamp, own-initial stamp | 2 (ours; FigJam uses a face photo) |
| Hover shows who placed it | 2 |
| Emoji stamps, recent stamps | 2 |
| Stamp sizes | 2 † |
| Team face stamps | No † (initial instead) |
| Emotes (floating emoji) | 2 |
| Cursor chat | 2 |
| Comments, threads, resolve, mentions, side list | 2 |
| Images in comments, comment notification settings | 2 † |
| High-fives, Bitmoji | No |
| Stickers, sticker packs | No |
| Component libraries | No |
| Widgets | No |
| Plugins | No |

### Facilitation and presenting

| FigJam feature | Phase |
|---|---|
| Voting session: prompt, votes per person, hidden until ended | MVP |
| Votes-left counter | MVP |
| Voting time limit, counted down in the vote bar, round ends by itself | MVP |
| Votes only on elements | MVP (stickies, shapes, text boxes) |
| Timer: set, start, pause, add a minute, stop | 2 |
| End-of-timer signal | 2 |
| Spotlight (present, follow with opt-out) | 2 |
| Follow by avatar | 2 |
| Presence avatars | MVP |
| Live cursors with names | 2 |
| Hide and reveal content | 2 |
| Lock content | MVP |
| Laser pointer | 2 (ours; not in FigJam) |
| Fullscreen | 2 (ours; Pana's Expand covers the MVP) |
| Facilitator role | 2, only if the workshop tools need it |
| Vote with any stamp | 2 |
| Results history | MVP |
| Who voted for what | 2 |
| Ask to spotlight someone | 2 |
| Timer music | No |
| Open sessions, visitor nicknames | No |
| Audio call, closed captions | No |

### Templates, import, export

| FigJam feature | Phase |
|---|---|
| Template picker on a new board | 2 (Pana makes boards on request in the MVP) |
| Insert a template onto a board | 2 |
| Your own templates | 2 |
| Duplicate a board | MVP |
| Export to PNG: board, selection, one section, 2× | MVP |
| Export to PDF, one page per section | 2 |
| Template search and categories | 2 |
| More built-in templates | 2 (Pana makes any layout on request) |
| Export to JPG | 2 |
| Stickies to CSV, tables to CSV | 2 |
| Paste several lines or a CSV as stickies | 3 |
| Import a FigJam board from its PDF and CSV, through Pana | 3 |
| Open a FigJam `.jam` file, paste from FigJam | No |
| Import from Miro, Mural, Lucid, Jamboard by PDF | No † |
| Community files, publishing templates | No |
| SVG export | No |

### Sharing, files, admin

| FigJam feature | Phase |
|---|---|
| Invite by email | MVP, by Pana user: the Host shares Whiteboard in Pana, Owners pick people from People and the Host's Circle |
| View and edit permissions | MVP (Owner, Editor and Viewer, plus the Host and Admins; a board's Group gets one Role) |
| Transfer ownership of a board | MVP (owner or admin) |
| Trash for deleted boards | MVP (15 days) |
| File list, rename, new board | MVP |
| Ask to edit | 2 † |
| Folders | 2 |
| Teams | Groups, step 15 (0.14.0); before or after the pilot, Juan decides |
| Starred boards, board search | 2 † |
| One list of own and shared boards | 2, after a test |
| Anyone with the link, passwords | No |
| Embed a board elsewhere | No |
| Seats, plans | No |
| Admin controls | MVP: the Host's People dialog, Admins and Groups (redesigned 10 Dec 2026) |

### AI

| FigJam feature | Phase |
|---|---|
| Summarise stickies | MVP, through Pana in chat |
| Generate a board from a prompt, including flows | MVP, through Pana |
| Sort stickies by theme | MVP, through Pana |
| Rewrite, translate, shorten text | MVP, through Pana |
| Scheduled board preparation | MVP, through Pana routines (ours) |
| Agent panel and AI buttons inside the board | No |
| Board to a slide deck, board to a spec document | No † |
| Jambot widget | No |

### Devices, access, integrations

| FigJam feature | Phase |
|---|---|
| Phone: view, pan, zoom | MVP |
| Phone: stickies, stamps, follow, timer, voting | 2 |
| Keyboard use of toolbar and dialogs | MVP |
| Contrast-checked colours | MVP |
| Two languages, two themes | MVP (ours) |
| Tablet editing, stylus drawing, touch undo | 2 |
| Screen reader mode, keyboard-only creation | 2 |
| Alt text for images | 2 |
| Meet, Zoom, Teams, Slack, Jira, Asana, GitHub built into Whiteboard | No (Pana brings their content) |
| Figma Design and Slides exchange | No |
| Desktop app, mobile app | No |
| REST API, plugin API, MCP server | No † |

## 11. What we do not know yet

### Platform facts not yet tested on Pana

| # | Fact | Features that depend on it | If it fails |
|---|---|---|---|
| 1 | A trick can go fullscreen | Fullscreen (Phase 2) | Pana's "Expand" button, which the MVP uses anyway. No longer a project gate. |
| 2 | Which keyboard keys reach the trick | Tool shortcuts, Space-drag, undo and redo keys | Use other keys, or buttons only. |
| 3 | A trick can read the clipboard on paste | Paste from other apps; Phase 3 "import a list as stickies" | Paste only works inside Whiteboard; lists go through Pana in chat. |
| 4 | A trick can play a sound | Timer sound at zero (Phase 2) | The timer flashes only. |
| 5 | The caller's identity holds in real use | Every role check, the member list, "who is here" | Pana confirmed from its server code that the host's Whiteboard gets the caller's Pana user id and email, set by the server. Still to see live: a Collaborator who also has their own Whiteboard, and the values staying the same over several days. First build step. |
| 6 | Asking for news once a second holds with about 20 people on the host's Pana | Live changes, who is here, selection lock | Updates slow down for everyone. Project gate. |
| 7 | A trick can store and serve image files, and how large | Images, image as section background | Images stay out. |
| 8 | A trick's back end can fetch outside web pages | Link preview cards | A pasted address stays a plain link. |
| 9 | How a trick can notify a person | Mentions, comment notifications | People only see mentions when they open the board. |
| 10 | How much storage a trick may use | Version history, images, Trash | Fewer snapshots, smaller limits, shorter Trash. |
| 11 | Pana rebuilds a FigJam board well from its PDF and CSV | Phase 3 import | Pana imports stickies and tables from CSV only; layout is rebuilt by hand. |
| 12 | Whether a Collaborator's change also wakes the host's Pana, which would cost the host tokens | Cost of busy boards | Ask the platform team. |
| 13 | A trick's back end can list the shares its person accepted and call a shared Whiteboard through Pana's local share route | One list of own and shared boards (Phase 2) | Shared boards stay in their own sidebar entries. Ask the platform team for a documented call. |
| 14 | The host's Whiteboard can read the host's Circle with `get_circle` on the Circle trick | The Circle people offered in "Who has access" and in Groups | People join People only on their first visit, and the pickers offer only People. Pana confirmed the call from code on 7 Dec 2026; it is local only and not documented for tricks, so it can change. |

The caller's name is settled: Pana gives a trick the caller's id and email, not a name or an avatar. Names come from People: the Circle name, or a name made from the email when the Circle has none (issue #65).

### Details the writer filled in (marked "proposed")

Juan did not decide these in the session. Each is a default that can be changed.

- Zoom range is 10% to 400%.
- Deleting a section deletes only its frame. Locking a section locks only its frame.
- A section placed with a click is 600 by 400; a new section is blue until another colour is picked, and has no name until one is typed ("Section" shows faded). An arrow attaches to a section when let go near its border (step 6).
- A shape grows in height when its text does not fit.
- The table tool has a button but no key.
- Duplicating a board does not copy its members.
- Changes made while the host is offline wait in the browser and are sent later.
- The Host types their own display name once, in the People dialog. Everyone else's name is their Circle name, or a name made from their email; the Host can rename them.
- A Group name is 1 to 60 characters, unique ignoring case; at most 50 Groups per Host and 200 people per Group.
- A duplicate has "No group".
- If a removed person's Pana share is still there and they open Whiteboard again, they are back in People with no access.
- "Ask your Pana to undo its last change" removes what it added without asking again, because you asked for it.
- "Import a CSV or a list as stickies" lays the stickies out in a grid.
- In a table cell, Tab moves to the next cell; list lines there are indented with the formatting bar.
- First-use tips are remembered in the browser, so a new browser shows them once more.
- Every item marked † in section 10.

### Open questions

- How many sticky and shape colours the palette has, and which design system tint tokens they use.
- The exact fonts. Earlier notes name Zodiak, Inter and JetBrains Mono; the design system's Type tokens are the source and have not been read in detail.
- Whether Ramírez's side agrees with importing through Pana from PDF and CSV, instead of the Figma API import they proposed and offered to own.
- Who builds what, if the build is shared with Ramírez's side.
- Whether the new people and Groups model (step 17) ships before the pilot or after it. The design review of 10 Dec 2026 aimed to invite the whole team on 11 Dec. Juan decides.
- Which Pana is the company host: a new company Pana, or Adolfo's for now (FigJam design review, 7 Dec 2026).
- The name Whiteboard must be checked for trademarks before it is shared outside the team.

## 12. Removed documents and what is still to write

### What was removed

On 4 Dec 2026 three files were removed from `docs/`. They described a smaller Whiteboard and disagreed with this document.

| Removed file | What it was |
|---|---|
| `whiteboard-spec.md` | The old scope: a fixed v1 with no images, no comments and PDF only. It also held the technical design. |
| `whiteboard-prompts.md` | Fifteen build prompts for Pana, written for the old v1. |
| `whiteboard-features.md` | A short overview with three tiers that no longer match the phases. |

They are still in the repo's git history, in commit `0e01ff9` and earlier.

### What they held that this document does not

This document says what Whiteboard does for the person using it. The removed files also said how to build it. Where that part stands now:

- **Technical design and build rules.** Written again for the MVP in `whiteboard-tech.md`: build rules, the data model, the `pull` and `sync` calls, roles per call, the list of queries and events, and the gates.
- **Build prompts.** Not needed any more: Claude Code writes the code directly (decided 7 Dec 2026). The order of the MVP's build steps, each with a "Done when" line, is in `whiteboard-plan.md`. Phase 2 and Phase 3 will get their own plans.
- **The gates.** The load test (section 11, item 6) and the live check of the caller's identity (item 5). Fullscreen is no longer a gate, because presenting moved to Phase 2.

### Pana's Notepad

- Pana's Notepad still holds `notes/pizarra-spec.md` and `notes/pizarra-prompts.md`, the old versions. Juan replaces them with one pointer note (`whiteboard-plan.md`, section 7). The docs here are not synced to the Notepad any more.

## 13. Sources

- The six FigJam tutorial video transcripts in `docs/research/figjam-videos/`.
- Figma's help centre, product pages and developer documentation, read on 4 Dec 2026. FigJam changes often; plan limits and AI features in particular may have moved since.
- The Design System trick on Juan's Pana, read on 4 Dec 2026.
- `pana-platform.md` for every platform fact, including Pana's answers of 4 Dec 2026 on sharing, caller identity and Panas acting on tricks.
- The planning meeting with Ramírez's side on 4 Dec 2026, 2:30pm (Granola notes, "Whiteboard project planning").
- Juan's decisions in the two sessions of 4 Dec 2026.
- The FigJam design review with Camila, Adolfo and Ramírez on 7 Dec 2026, 2:45pm (Granola notes, "UnSaaScribe design review: FigJam"), and Juan's decisions on it in a question-by-question session the same day: the selection lock, one company host, the admin and owner roles, Publish and Collaborate, voting in the MVP, and templates out of the MVP.
- The second FigJam design review with Camila, Adolfo and Ramírez on 10 Dec 2026, 1:30pm (Granola notes, "(Hold) UnSaaScribe design review 2: FigJam"), and Juan's decisions on it in a question-by-question session the same day: the new people, access and roles model in section 3.
- Ramírez's FigJam board "Figjam on Pana", read on 4 Dec 2026, and Juan's decisions on what it showed: nested lists, copy between boards, the three helps in 6.13 and Shift plus 1 moved into the MVP; pen and `.jam` reading unchanged.
