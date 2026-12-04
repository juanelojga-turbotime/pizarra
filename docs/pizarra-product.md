# Pizarra: what the trick will do

Status: draft for Juan, 4 Dec 2026. No code yet.

This is the source of truth for what Pizarra will do. It was agreed with Juan in a question-by-question session on 4 Dec 2026. It replaces the old spec, the old build prompts and the old features overview, which were removed from this repo on the same day so they cannot cause confusion. Section 12 says what they held and what still has to be written.

It is written for people: the team and Ramírez's side. It says how Pizarra behaves for the person using it. It does not say how to build it.

## Contents

1. What Pizarra is
2. How to read this document
3. People, access and roles
4. How it works on Pana
5. Look and feel: the Pana design system
6. MVP: every feature in detail
7. Phase 2: daily use
8. Phase 3: moving over from FigJam by hand
9. Not planned
10. Master list: every FigJam feature and its phase
11. What we do not know yet
12. Removed documents and what is still to write
13. Sources

## 1. What Pizarra is

Pizarra is a whiteboard trick for Pana. It replaces our FigJam subscription for internal work and client workshops.

- Each person hosts their own boards on their own Pana.
- People who have Pana join a board through their own Pana.
- Everyone else watches the facilitator's shared screen.
- It is an internal tool. There is no billing, no signup and no public link.

The aim is the full range of what FigJam does, reached in phases. The first phase, the MVP, is the smallest Pizarra with which we can run one real client workshop from start to finish without opening FigJam.

## 2. How to read this document

### The four phases

| Phase | Test for a feature to be in it |
|---|---|
| MVP | A real client workshop cannot run without it. |
| Phase 2: daily use | The team misses it in everyday work, but a workshop runs without it. |
| Phase 3: moving over | It helps people leave FigJam for good. There is no automatic import. |
| Not planned | We decided not to build it. It is listed with the reason, so nobody thinks we forgot it. |

### The block used for each MVP feature

- **What it is.** One or two sentences.
- **How you use it.** The steps, in order.
- **Rules.** Limits and edge cases.
- **Who.** Which roles can do it.
- **On a phone.** How it behaves in the participant view.
- **Different from FigJam.** Only when it differs.
- **Depends on.** Only when it relies on something not yet tested on Pana.

Phase 2 and Phase 3 features get a shorter block.

### Two marks

- **(proposed)** marks a detail the writer filled in so the description is complete. Juan did not decide it in the session. Section 11 collects them.
- **Depends on** points to a platform fact in section 11.

## 3. People, access and roles

### Who can join

- A person with their own Pana can join a board. Two things must be true: the host shared the Pizarra trick with them in Pana, and the host or a facilitator added their email to that board.
- A person without Pana cannot join. They watch the facilitator's shared screen. This is why presenting and fullscreen are in the MVP.
- There are no public links, no anonymous visitors and no "anyone with the link" option. This holds in every phase.

### How someone gets in, step by step

1. The host shares the Pizarra trick with the person in Pana. The person sees Pizarra in their sidebar with "Pending invitation" and accepts it.
2. The host, or a facilitator of the board, opens the board's members panel and adds the person's email with a role.
3. The person opens Pizarra on their own Pana. Their board list shows every board they are a member of.
4. The members panel reminds the host of step 1, because adding an email alone is not enough.

### Roles

Roles are set per board. The same person can be a facilitator on one board and a viewer on another.

| What you can do | Owner | Facilitator | Editor | Viewer |
|---|---|---|---|---|
| See the board live, follow the presenter, see the laser and the timer | yes | yes | yes | yes |
| Add, edit and delete content | yes | yes | yes | no |
| Place stamps | yes | yes | yes | no |
| Vote in a voting round | yes | yes | yes | no |
| Present and use the laser | yes | yes | yes (proposed) | no |
| Start, reveal and reset voting | yes | yes | no | no |
| Run the timer | yes | yes | no | no |
| Lock and unlock items | yes | yes | no | no |
| Hide and reveal sections | yes | yes | no | no |
| Manage the board's members | yes | yes | no | no |
| Export to PDF | yes | yes | no | no |
| Rename and duplicate the board | yes | yes (proposed) | no | no |
| Create and delete boards | yes | no | no | no |

- The owner is the person on whose Pana the trick is installed. They have every right on every one of their boards.
- A locked item can only be moved, edited or unlocked by a facilitator or the owner.
- Every action is checked against the person's email and role on the host's Pana. The interface also hides what your role cannot do, so you do not see buttons that would be refused.

**Different from FigJam.** FigJam has two levels, "can view" and "can edit", and no facilitator. In FigJam anyone in the file can run the timer, and any editor can lock, hide and end a vote. Pizarra adds the facilitator role so a workshop cannot be disturbed by a participant.

## 4. How it works on Pana

This section explains the limits that shape the features. The detail is in `pana-platform.md`.

- **Boards live on the host's Pana.** If the host's Pana is offline, its boards are offline. Nobody can open them until it is back.
- **Changes arrive by asking, not by pushing.** Pana has no live channel for tricks. Each open board asks the host's Pana for news about once per second. So other people's changes and cursors appear after about one second, not instantly.
- **Last write wins, per object.** If two people change the same sticky in the same second, the later change stays. Two people changing different objects never conflict.
- **A lock on text.** While someone types in a sticky, shape or text box, others see "<name> is editing" and cannot change that text. This avoids the most common conflict.
- **Everything saves by itself.** There is no save button.
- **Code and data are separate.** The trick's code is versioned through Backstage in a private GitHub repo. Board data is not: it stays in the trick's data folder on the host's Pana and must be backed up separately.
- **Size limits.** One call carries about 2 MB and must finish in 30 seconds. Very large boards are loaded in parts.

## 5. Look and feel: the Pana design system

Pizarra uses the Pana design system and its components for every control. This is the "Design System" trick shared by Camila (trick id `com.turbo.paco-template`), also known as the PACO kit.

### Rules Pizarra follows

These come from the design system's own `DESIGN.md`.

- Reuse a design system component whenever one does the job. Do not restyle it locally.
- Every colour, space, corner radius, font size, shadow and motion value comes from a design system token. No hand-picked colour values.
- Icons are Hugeicons only.
- Light and dark themes, and every state of every control, are designed.
- Pana already draws the frame around a trick: the title, back, share, refresh, expand and close. So Pizarra shows no title bar, no back button and no close button of its own. It starts straight with the board list or the board.
- The design system is a starting point, not a ceiling. Where it has no component, the new part is built from its tokens. In Pizarra that part is the canvas and the objects on it.

### Which component is used where

| Part of Pizarra | Design system component |
|---|---|
| Bottom toolbar | ToggleButtonGroup of ToggleButtons, one per tool; IconButton for one-shot actions such as undo |
| Name of each toolbar icon | Tooltip |
| Options of the selected object (colour, width, straight or elbow) | Popover, with SegmentedControl for either-or choices and Switch for on-off choices |
| Right-click menu on an object or on the canvas | ContextMenu, always with a matching Dropdown ("More" button) so touch users reach the same actions |
| Board list (home screen) | Card per board, EmptyState when there are none |
| Board actions: rename, duplicate, delete | Dropdown on the card |
| Confirm deleting a board | AlertDialog |
| New board and template picker | Dialog on wide screens, BottomSheet on narrow ones |
| Members panel | Dialog or BottomSheet, with TextInput for the email, Selector for the role, List for the members, Avatar and Badge for name and role |
| "Who is here" | AvatarGroup, with "+N" when there are many |
| Voting set-up | Popover with NumberInput (votes per person) and TextInput (prompt) |
| Votes left, vote counts | Badge |
| Timer | Popover with NumberInput for minutes and seconds, Button and IconButton for start, pause, +1 min, reset |
| "Copied", "Board duplicated", "Undo" after delete | Toast |
| "Host is offline", "View only", "Voting is open" | Banner |
| Loading a board | Skeleton for the board list, Spinner on the board |
| Zoom control | ButtonGroup: minus, percentage, plus, fit |
| Export dialog | Dialog with RadioList: whole board, selection, one section |
| Help text next to a setting | InfoTip |

### What is drawn by Pizarra itself

Stickies, shapes, text, arrows, pen strokes, sections, stamps, cursors and the laser are drawn on the canvas. They are not design system components. Their colours, fonts, corner radii and shadows still come from the design system's tokens, so the board matches the rest of Pana in both themes.

The board looks clean and flat, like FigJam. It does not imitate hand drawing.

## 6. MVP: every feature in detail

### 6.1 The canvas

#### Infinite canvas

- **What it is.** One endless board with a dot grid. There are no pages and no edges.
- **How you use it.** Open a board and you see its content, zoomed to fit.
- **Rules.** Only what is on screen is drawn, so a board with thousands of objects stays smooth.
- **Who.** Everyone.
- **On a phone.** Same board, same content.

#### Pan

- **What it is.** Moving your view across the board.
- **How you use it.** Hold Space and drag. Or pick the hand tool and drag. Or scroll with two fingers on a trackpad. With a mouse wheel, scroll moves up and down and Shift plus scroll moves sideways.
- **Rules.** Panning moves only your own view. It also stops you following a presenter.
- **Who.** Everyone.
- **On a phone.** Drag with one finger on empty board, or with two fingers anywhere.
- **Depends on.** Which keys reach the trick (section 11, item 2).

#### Zoom and zoom to fit

- **What it is.** Getting closer or further away, from 10% to 400% (proposed range).
- **How you use it.** Ctrl or Cmd plus the mouse wheel, pinch on a trackpad, or the minus and plus buttons next to the percentage. "Fit" shows the whole board.
- **Rules.** Zoom centres on the pointer. Text stays sharp at every zoom level.
- **Who.** Everyone.
- **On a phone.** Pinch with two fingers. A "Fit" button is in the view controls.

#### Back to content

- **What it is.** A button that appears when you are far from everything on the board. One click brings you back.
- **How you use it.** Click "Back to content" above the toolbar.
- **Rules.** It only shows when nothing on the board is in view.
- **Who.** Everyone.
- **On a phone.** Same.

#### Select

- **What it is.** Choosing what your next action applies to.
- **How you use it.** Click an object. Shift-click adds or removes one. Drag on empty board to draw a box; everything the box touches is selected. Ctrl or Cmd plus A selects everything.
- **Rules.** Box select skips locked objects. Selecting a section does not select what is inside it, but moving the section moves it all. Other people's changes arriving never clear your selection.
- **Who.** Owner, facilitator, editor. Viewers cannot select.
- **On a phone.** Tap a sticky to select it. There is no box select.

#### Move and nudge

- **What it is.** Changing where an object is.
- **How you use it.** Drag the selection. Or press the arrow keys to move it a little; Shift plus an arrow moves it further.
- **Rules.** Arrows attached to a moved object follow it. An object dropped inside a section joins that section.
- **Who.** Owner, facilitator, editor. Locked objects: facilitator and owner only.
- **On a phone.** Drag a selected sticky.

#### Resize

- **What it is.** Changing an object's size.
- **How you use it.** Drag a handle on the edge or corner of the selection. Hold Shift to keep the proportions.
- **Rules.** Each kind of object resizes in its own way. Stickies have two widths and grow in height by themselves (see 6.2). Shapes and sections resize freely. Arrows have no size; you move their ends.
- **Who.** Owner, facilitator, editor.
- **On a phone.** Not available.

#### Delete

- **What it is.** Removing the selection.
- **How you use it.** Press Delete or Backspace, or choose Delete in the right-click menu.
- **Rules.** Deleting a shape leaves its arrows in place with a free end. Deleting a section deletes what is inside it (proposed); a toast offers Undo. You can always undo your own delete.
- **Who.** Owner, facilitator, editor.
- **On a phone.** A selected sticky shows a delete button.

#### Copy, paste and duplicate

- **What it is.** Making more of what you already have.
- **How you use it.** Ctrl or Cmd plus C, then V. Ctrl or Cmd plus D duplicates in one step. Alt-drag also drags out a copy.
- **Rules.** A copy lands next to the original, or at the pointer when you paste. Copying a section copies its contents. Arrows between copied objects are copied with them. Pasting plain text from another app makes one text box.
- **Who.** Owner, facilitator, editor.
- **On a phone.** Not available.
- **Depends on.** Reading the clipboard on paste (section 11, item 3). If Pana blocks it, copy and paste still work inside Pizarra, but not from other apps.

#### Undo and redo

- **What it is.** Stepping back through your own changes, and forward again.
- **How you use it.** Ctrl or Cmd plus Z to undo, with Shift to redo. Both are also in the toolbar.
- **Rules.** Undo only touches your own changes, never someone else's. The history is kept in your browser and is lost when you close the board.
- **Who.** Owner, facilitator, editor.
- **On a phone.** Undo and redo buttons in the participant view.

#### Layer order

- **What it is.** Deciding what sits on top when objects overlap.
- **How you use it.** Right-click and choose "Bring to front" or "Send to back".
- **Rules.** Sections always sit behind what is inside them.
- **Who.** Owner, facilitator, editor.
- **On a phone.** Not available.

#### Toolbar and shortcuts

- **What it is.** One bar at the bottom of the board holds every tool. Each tool also has a key.
- **How you use it.** Click a tool or press its key. Planned keys: V select, H hand, S sticky, T text, R rectangle, O ellipse, D diamond, A arrow, P pen, F section, E stamp, L laser. Escape returns to select.
- **Rules.** Hovering a tool shows its name and key. The bar shows only what your role can use. The toolbar and all dialogs can be used with the keyboard alone.
- **Who.** Everyone sees the tools their role allows.
- **On a phone.** A shorter bar: sticky, stamp, vote, follow.
- **Depends on.** Which keys reach the trick (section 11, item 2).

### 6.2 Sticky notes

#### Sticky note

- **What it is.** A coloured note with text. The main object in every brainstorm and retro.
- **How you use it.** Press S or pick the sticky tool, then click the board. The note appears and you type straight away. Click away to finish. Double-click a sticky to edit it again.
- **Rules.** A sticky holds text only. The text keeps one readable size; it does not shrink to fit.
- **Who.** Owner, facilitator, editor.
- **On a phone.** Tap the sticky button, then tap the board. The keyboard opens.
- **Different from FigJam.** In FigJam, dragging a corner shrinks the note and its text. In the MVP the text size never changes.

#### Colours

- **What it is.** A fixed set of sticky colours, taken from the design system's tint tokens.
- **How you use it.** Select one or more stickies and pick a colour in the options popover. The last colour you used is the colour of your next sticky.
- **Rules.** You cannot pick a free colour. Text is always dark, so it stays readable on every colour in both themes.
- **Who.** Owner, facilitator, editor.
- **On a phone.** Colour picker in the sticky's options.

#### Two widths and growing height

- **What it is.** A sticky is either square or wide. Its height grows as you type.
- **How you use it.** Drag the side handle to switch between square and wide, or choose the width in the options.
- **Rules.** There are only these two widths. A long paragraph makes the note taller, never wider.
- **Who.** Owner, facilitator, editor.
- **On a phone.** Width choice in the sticky's options.

#### Author name

- **What it is.** The name of the person who made the sticky, shown small in its bottom corner.
- **How you use it.** It appears by itself. A switch in the options hides or shows it, for one sticky or for a whole selection.
- **Rules.** The name comes from the board's member list. Hiding the name does not remove who wrote it from the data; a facilitator can show it again.
- **Who.** Owner, facilitator, editor can toggle it.
- **On a phone.** Names show; the toggle is not available.
- **Depends on.** Whether Pana gives the caller's name (section 11, item 5). Until then the name is the one typed in the members panel.

#### Quick-add a neighbour sticky

- **What it is.** A fast way to write many stickies in a row.
- **How you use it.** Hover a sticky and click the plus that appears on one of its sides. A new sticky of the same colour and width appears on that side, ready to type. Ctrl or Cmd plus Enter while typing does the same to the right.
- **Rules.** No arrow is drawn between the two stickies.
- **Who.** Owner, facilitator, editor.
- **On a phone.** Not available. Use the sticky button.

### 6.3 Shapes and text

#### Shapes

- **What it is.** Rectangle, ellipse and diamond. Used for flows and diagrams.
- **How you use it.** Press R, O or D, or pick the shape tool, then click or drag on the board.
- **Rules.** Shapes resize freely. They never show an author name.
- **Who.** Owner, facilitator, editor.
- **On a phone.** You see shapes but cannot create or edit them.
- **Different from FigJam.** FigJam has 14 basic shapes and 16 flowchart shapes. The MVP has three. The rest come in Phase 2.

#### Text inside a shape

- **What it is.** Every shape can hold text, centred.
- **How you use it.** Double-click the shape and type.
- **Rules.** Resizing the shape does not change the text size. If the text does not fit, the shape grows in height (proposed).
- **Who.** Owner, facilitator, editor.

#### Fill

- **What it is.** The colour inside a shape.
- **How you use it.** Select the shape and pick a colour from the palette, or choose "No fill" to keep only the outline.
- **Rules.** Colours come from the same fixed palette as stickies. The outline takes its colour from the fill.
- **Who.** Owner, facilitator, editor.

#### Text box

- **What it is.** Text on the board that is not inside a shape. Used for titles and instructions.
- **How you use it.** Press T, click the board and type. Choose one of three sizes: small, medium, large.
- **Rules.** Click for a box that grows sideways as you type. Drag for a box with a fixed width that wraps.
- **Who.** Owner, facilitator, editor.
- **On a phone.** You see text but cannot create it.
- **Different from FigJam.** FigJam has four fonts, five preset sizes and custom sizes. The MVP has one font and three sizes.

#### Bold, bullet list and links

- **What it is.** Simple formatting inside stickies, shapes and text boxes.
- **How you use it.** While editing text, select some of it and press Ctrl or Cmd plus B for bold, or use the small formatting bar: bold, bullet list, link. For a link, paste or type the address.
- **Rules.** A link opens in a new browser tab. It works for viewers too.
- **Who.** Owner, facilitator, editor.
- **On a phone.** Links open. Formatting is not available.

### 6.4 Arrows and the pen

#### Arrow tool

- **What it is.** A line with an arrowhead that connects two objects and stays connected.
- **How you use it.** Press A. Drag from one object to another. While you drag over an object, dots show where the arrow can attach. Drop on a dot and the end is attached.
- **Rules.** An arrow can attach to shapes, stickies, text boxes and sections. Moving or resizing an attached object moves the arrow with it. An end dropped on empty board stays free and does not follow anything. Deleting an object leaves its arrows with a free end.
- **Who.** Owner, facilitator, editor.
- **On a phone.** You see arrows but cannot draw them.

#### Straight or elbow

- **What it is.** Two arrow styles: a straight line, or a line with right-angle bends.
- **How you use it.** Select the arrow and choose the style in the options.
- **Rules.** An elbow arrow picks its own route around the two objects. You cannot move the bends by hand in the MVP.
- **Who.** Owner, facilitator, editor.

#### Label

- **What it is.** A short text on the arrow, such as "yes" or "no".
- **How you use it.** Double-click the arrow and type.
- **Rules.** The label sits in the middle of the arrow and moves with it.
- **Who.** Owner, facilitator, editor.

#### Quick-add a connected shape

- **What it is.** The fast way to build a flowchart.
- **How you use it.** Hover a shape. An arrow button appears on each side. Click one, and a copy of the shape with the same style appears on that side, joined by an arrow, ready to type.
- **Rules.** Works on shapes. On stickies the same hover adds a neighbour without an arrow (see 6.2).
- **Who.** Owner, facilitator, editor.

#### Pen

- **What it is.** Freehand drawing.
- **How you use it.** Press P and draw. Choose one of a few palette colours and one of two widths, thin or thick.
- **Rules.** Each stroke is its own object and is smoothed after you draw it. To remove a stroke, select it and press Delete. There is no eraser tool in the MVP.
- **Who.** Owner, facilitator, editor.
- **On a phone.** You see strokes but cannot draw.

### 6.5 Sections and control of the board

#### Section

- **What it is.** A named frame that organises part of the board and carries what is inside it.
- **How you use it.** Press F, or pick the section tool, and drag a frame. Or select some objects, right-click and choose "Create section". Double-click the name above the frame to rename it.
- **Rules.** An object dropped inside a section belongs to it. Moving the section moves everything in it. Selecting and sorting stickies inside a section never drags the section itself. PDF export uses sections as pages.
- **Who.** Owner, facilitator, editor.
- **On a phone.** You see sections and can add stickies inside them.

#### Section colour

- **What it is.** A background colour for the section, for colour coding.
- **How you use it.** Select the section and pick a palette colour.
- **Who.** Owner, facilitator, editor.

#### Hide and reveal a section

- **What it is.** Keeping a section's contents out of sight until the facilitator is ready.
- **How you use it.** Select the section and click the eye button. Click it again to reveal.
- **Rules.** While hidden, everyone except facilitators and the owner sees the frame and its name, but not what is inside. The hidden contents are not sent to their devices at all, so they cannot be found by other means. Facilitators and the owner still see the contents, dimmed, with a "Hidden" badge.
- **Who.** Owner, facilitator.
- **On a phone.** Hidden sections show as empty frames.
- **Different from FigJam.** In FigJam any editor can hide and reveal.

#### Lock and unlock

- **What it is.** Protecting an object or a whole section from being moved or changed.
- **How you use it.** Select it, then right-click and choose Lock, or press Ctrl or Cmd plus Shift plus L. Do the same to unlock.
- **Rules.** A locked object cannot be moved, edited, deleted or connected to by editors. It shows a small lock when selected. Locking a section locks its frame and its contents (proposed). Votes and stamps can still be placed on a locked object.
- **Who.** Owner, facilitator.
- **Different from FigJam.** In FigJam any editor can lock and unlock.

### 6.6 Working together

#### Live changes

- **What it is.** Everyone on the board sees everyone's changes.
- **How you use it.** Nothing to do. It is always on.
- **Rules.** A change reaches others within about one second. When a browser tab is in the background it asks for news less often, every 3 to 5 seconds. If two people change the same object at once, the later change stays.
- **Who.** Everyone.
- **On a phone.** Same.
- **Different from FigJam.** FigJam is instant. Pizarra is about one second behind.
- **Depends on.** The load test with about 20 people (section 11, item 6).

#### Cursors with names

- **What it is.** Each person's pointer on the board, in their colour, with their name.
- **How you use it.** Nothing to do.
- **Rules.** Cursors move smoothly between updates, not in jumps. A cursor disappears about 10 seconds after its person leaves or goes idle.
- **Who.** Everyone sees them. Viewers' cursors are shown too (proposed).
- **On a phone.** You see others' cursors. A phone has no cursor of its own.

#### Who is here

- **What it is.** A row of avatars at the top of the board, one per person on it now.
- **How you use it.** Look at it. Click an avatar to follow that person (see 6.8).
- **Rules.** The avatar is the person's initial in their colour. When there are many, the row ends in "+N".
- **Who.** Everyone.
- **On a phone.** A count that opens the list.

#### Text lock

- **What it is.** Only one person can type in a given text at a time.
- **How you use it.** Start editing. Others see "<name> is editing" on that object.
- **Rules.** The lock covers the text only. Others can still move the object. The lock ends when you click away, or 5 seconds after you stop renewing it, for example if your connection drops.
- **Who.** Applies to everyone who can edit.

#### Board list

- **What it is.** The home screen of Pizarra: every board you own or are a member of.
- **How you use it.** Open Pizarra. Click a board to open it. "New board" creates one, blank or from a template. Each board's menu has rename, duplicate and delete.
- **Rules.** Deleting asks you to confirm and cannot be undone. Duplicate copies the content, not the members (proposed). Boards hosted by other people show their host's name.
- **Who.** Everyone sees their boards. Only the owner creates and deletes.
- **On a phone.** Same list, without create and delete.

#### Autosave

- **What it is.** Every change is stored as you make it.
- **Rules.** If the host's Pana cannot be reached, a banner says so. Your changes wait in your browser and are sent when it is back (proposed).

#### Members panel

- **What it is.** The list of people on one board, with their roles.
- **How you use it.** Click "Members" on the board. Type an email, choose a role, click Add. Change a role with the selector next to a name. Remove a person with the button on their row.
- **Rules.** A role change applies at once, without the person reloading. Removing someone closes the board for them. The panel reminds you that the person also needs the trick shared with them in Pana. Next to each email you type a display name, used for cursors and stickies until Pana can give us names.
- **Who.** Owner, facilitator.
- **On a phone.** Not available.

### 6.7 Workshop tools

#### Dot voting

- **What it is.** A round in which each person gets a number of votes to place on the ideas they prefer. Nobody sees the others' votes until the facilitator reveals them.
- **How you use it.**
  1. The facilitator opens "Voting", types a short prompt such as "Pick your three favourites", sets the votes per person, and clicks Start.
  2. Everyone sees a banner with the prompt and their votes left.
  3. Each person clicks objects to place a vote on them. Clicking your own vote again takes it back.
  4. The facilitator clicks Reveal. Everyone now sees the count on each object, and the objects with the most votes are highlighted.
  5. The facilitator clicks Reset to end the round and clear the dots.
- **Rules.** Votes land only on stickies, shapes and text boxes. A click on empty board shows a hint instead. You may put more than one vote on the same object (proposed). During the round you see only your own votes. Counts are not sent to anyone's device before the reveal. One round at a time per board. People who join during a round get the full number of votes.
- **Who.** Start, reveal, reset: owner, facilitator. Vote: owner, facilitator, editor. Viewers watch.
- **On a phone.** Full voting: banner, votes left, tap to vote.
- **Different from FigJam.** In FigJam you vote by stamping and anyone can end the vote. Results there also show who voted for what; in the MVP only the counts show (proposed).

#### Shared timer

- **What it is.** One countdown that everyone on the board sees.
- **How you use it.** The facilitator opens the timer, types a duration or keeps the default of 3 minutes (proposed), and clicks Start. Pause, Resume, "+1 min" and Reset are next to it.
- **Rules.** The countdown is the same on every screen, within one second, because it is based on the end time and not on each device counting by itself. At zero the timer flashes and plays one soft sound. One timer per board.
- **Who.** Control: owner, facilitator. See: everyone.
- **On a phone.** The countdown shows at the top.
- **Different from FigJam.** In FigJam anyone can start and stop the timer, and there is music. Pizarra has no music.
- **Depends on.** Sound from a trick (section 11, item 4). If sound is blocked, the timer only flashes.

#### Stamps

- **What it is.** A small mark placed on anything, for quick feedback without a voting round. Also used to tick off agenda items and to show status.
- **How you use it.** Press E or pick the stamp tool, choose a stamp, and click an object or the board. The six stamps are thumbs up, thumbs down, star, question mark, check, and your own initial in your colour.
- **Rules.** A stamp placed on an object moves with it. Hovering a stamp shows who placed it. You can remove your own stamps; facilitators and the owner can remove any. Stamps are not counted and are separate from voting.
- **Who.** Owner, facilitator, editor.
- **On a phone.** Stamp button, then tap.
- **Different from FigJam.** FigJam has a wheel with more stamps and any emoji, and a face stamp with your photo. The MVP has six, and your initial instead of a photo.

### 6.8 Presenting

#### Fullscreen

- **What it is.** The board fills the whole screen, for screen sharing with people who have no Pana.
- **How you use it.** Click the fullscreen button on the board. Press Escape to leave.
- **Rules.** The toolbar stays. Pana's own frame is hidden.
- **Who.** Everyone.
- **Depends on.** Fullscreen from a trick (section 11, item 1). This is a gate for the whole project. Pana's frame has an "Expand" button that makes a trick fill the window; that is the fallback if true fullscreen is blocked.

#### Present

- **What it is.** Sharing your view so that others see what you see.
- **How you use it.** Click "Present". Everyone on the board gets a notice: "<name> is presenting", with a few seconds to click "Not now". After that their view follows yours. Click "Stop presenting" to end.
- **Rules.** You see how many people follow you. Followers' views move smoothly, about 1.2 seconds behind yours. One presenter at a time; starting to present takes over from the previous presenter (proposed).
- **Who.** Owner, facilitator, editor (proposed).
- **On a phone.** You can follow. You cannot present.
- **Different from FigJam.** Same idea as FigJam's "Spotlight me", with a longer delay.

#### Follow a person

- **What it is.** Watching the board through someone else's eyes, without them presenting.
- **How you use it.** Click their avatar in "Who is here". A frame in their colour shows you are following. Click "Stop following", or pan or zoom yourself, to stop.
- **Who.** Everyone.
- **On a phone.** Tap a name in the people list.

#### Laser pointer

- **What it is.** A glowing trail that follows the presenter's pointer and fades, to point at things while talking.
- **How you use it.** Press L and move the pointer. Press Escape or pick another tool to stop.
- **Rules.** The trail leaves nothing on the board. Others see it about 1.2 seconds late, smoothed so it does not jump. Because of the delay it will not match the presenter's voice exactly in a call. On a shared screen there is no delay, because viewers watch the presenter's own screen.
- **Who.** Owner, facilitator, editor (proposed).
- **On a phone.** You see the laser.
- **Different from FigJam.** FigJam has no laser.

### 6.9 Templates and output

#### Built-in templates

- **What it is.** Five ready layouts, made of sections and stickies.
  - **Brainstorm:** a prompt area at the top, free space for stickies, an empty "Clusters" section.
  - **Meeting agenda:** standing items, new items, decisions.
  - **Retro:** went well, to improve, actions.
  - **Four corners:** strongly agree, agree, disagree, strongly disagree.
  - **SWOT:** strengths, weaknesses, opportunities, threats.
- **How you use it.** Click "New board" and pick a template, or pick "Blank".
- **Rules.** Template text follows your Pana language, English or Spanish. Everything in a template can be moved and edited after it is placed.
- **Who.** Owner.

#### Your own templates

- **What it is.** Saving a layout you built so you can reuse it.
- **How you use it.** Select some objects, or nothing for the whole board, and choose "Save as template". Give it a name. It then appears in the template picker next to the built-in ones. You can delete your own templates there.
- **Rules.** A template is a copy. Changing it later does not change boards made from it. Your templates live on your Pana and are yours only.
- **Who.** Owner, facilitator.

#### Insert a template onto a board

- **What it is.** Adding a template to a board that already has content.
- **How you use it.** Choose "Insert template" in the board menu, pick one, and click where it should go.
- **Who.** Owner, facilitator, editor.

#### PDF export

- **What it is.** The record of the session, as a file to send to the client.
- **How you use it.** Click "Export" and choose: whole board, current selection, or one section. The PDF downloads to your computer.
- **Rules.** One page per section, ordered left to right, then top to bottom. Objects outside any section go on a last page. Each page has the board name and the date. Text in the PDF matches the board's fonts. Hidden sections are exported only if you tick "Include hidden sections" (proposed).
- **Who.** Owner, facilitator.
- **On a phone.** Not available.

### 6.10 Pana from chat

- **What it is.** Pana can work with your boards when you ask in chat. This is Pizarra's answer to FigJam's AI. There are no AI buttons inside the board.
- **How you use it.** Write to your Pana in plain words. In the MVP it can:
  - list your boards;
  - create a board from a template;
  - add a list of ideas as stickies into a section you name;
  - read a board and summarise it section by section.
- **Rules.** Pana has the same rights as the person asking. If you are a viewer on a board, Pana cannot change it for you. What Pana adds appears on the board like anyone else's changes.
- **Who.** Anyone, within their own role.

### 6.11 Phones

- **What it is.** On a phone you are a participant, not an editor of the whole board.
- **How you use it.** Open Pizarra on your phone. Pizarra shows the participant view by itself when it detects a touch screen without a mouse.
- **What you can do.** Look around the board, follow the presenter, add and edit stickies, change a sticky's colour, vote, place stamps, see the timer and the laser, undo and redo.
- **What you cannot do.** Shapes, text boxes, arrows, pen, sections, lock, hide, members, templates, export, presenting.
- **Rules.** Your role still applies: a viewer on a phone only looks and follows. A tablet with a mouse or trackpad gets the full editor.

### 6.12 Languages, themes and access for everyone

- **Languages.** The whole interface is in English and Spanish and follows your Pana language setting. Board content is not translated.
- **Themes.** Light and dark, following Pana.
- **Keyboard.** The toolbar and every dialog can be reached and used with the keyboard alone.
- **Contrast.** Every preset colour for stickies, shapes and sections is checked for contrast with its text in both themes.

## 7. Phase 2: daily use

These are planned after the MVP. Each is described briefly. Details will be settled when the phase starts.

### 7.1 Canvas and arranging

| Feature | What it will do |
|---|---|
| Align | Line up a selection: left, centre, right, top, middle, bottom. |
| Tidy up | Arrange three or more selected objects into an even grid in one click. |
| Spacing and swap handles | After tidy up, drag a line to change the spacing, or drag an item to swap places. |
| Group and ungroup | Make several objects behave as one. Ctrl or Cmd plus G. |
| Find and replace | Search all text on the board, jump between results, replace one or all. |
| Rotate and flip | Rotate in 15-degree steps; flip left-right or up-down. Stickies do not rotate. |
| Pages | Several boards inside one board file, with a page list. |
| Version history | Automatic snapshots of a board, with view and restore. Depends on how much storage a trick may use. |
| Quick actions | A command box: type "sticky" or "export" and press Enter. Uses the design system's CommandPalette. |

### 7.2 Stickies, shapes and text

| Feature | What it will do |
|---|---|
| Mentions | Type @ and a name inside a text. The person is told. Depends on how a trick can notify a person. |
| Corner-drag scaling | Dragging a sticky's corner makes the note and its text smaller or larger. |
| Shape library | Flowchart shapes (rounded box, parallelogram, cylinder, document and more) and extra basic shapes (triangle, star, plus, arrows, speech bubble). |
| Change shape type | Switch a placed shape to another type, keeping its text. |
| Any colour | A colour picker and hex code next to the palette, with see-through fills. |
| Dashed border | Solid or dashed outline on shapes. |
| More text formatting | Strikethrough, numbered lists, text colour, left, centre and right alignment, a choice of fonts, exact font sizes. |
| Markdown shortcuts | Typing `**bold**`, `- item` or `# title` formats as you type. |
| Code blocks | A box for code with syntax colours. |

### 7.3 Arrows and drawing

| Feature | What it will do |
|---|---|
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
| Link to a section | Copy a link that opens the board at that section. Pana confirmed a trick can read such a link. |
| Lock background only | Lock a section's frame but leave its contents free. |
| Remove a section, keep its contents | Delete only the frame. |
| Image as section background | Needs images first. |

### 7.5 Working together

| Feature | What it will do |
|---|---|
| Comments | Pin a comment to a point or an object. Replies form a thread. Tag a person. Resolve when done. A side list shows all comments. Viewers can comment. |
| Cursor chat | Press `/` and type; the words follow your cursor for a few seconds and are not kept. |
| Emoji reactions | Click an emoji and it floats up and fades for everyone. Viewers can use it. |
| Ask someone to present | Invite another person to take over presenting. |
| Hide other cursors | A switch that hides everyone else's cursors on your screen, useful when sharing your screen. |

### 7.6 Workshop tools

| Feature | What it will do |
|---|---|
| Emoji stamps | Any emoji as a stamp, plus recent ones. |
| Vote with any stamp | Voters choose which stamp marks their votes. |
| Stamp sizes | Hold to make a stamp bigger. |
| Voting results | Keep past rounds, and show who voted for what after the reveal. |

### 7.7 Templates and output

| Feature | What it will do |
|---|---|
| PNG and JPG export | A picture of the board, a selection or a section. |
| Stickies to CSV | One row per sticky: its text and its author. |
| Template search and categories | Find a template by name or by kind of session. |
| More built-in templates | Check-in, icebreakers, service blueprint, calendar and others the team asks for. |

### 7.8 Richer content

| Feature | What it will do | Depends on |
|---|---|---|
| Images | Paste, drop or pick an image. Crop it, resize it, add alt text. | Whether a trick can store and serve image files, and the size limits |
| Tables | Rows and columns of text cells. Add, delete, move and resize rows and columns; cell colour; merge cells; paste from a spreadsheet; import and export CSV. | Nothing new |
| Mind maps | A root node with "add child" and "add sibling" buttons; branches arrange themselves. | Nothing new |
| Link preview cards | Pasting a web address makes a card with the page's title, description and picture. It opens in a new tab. | Whether a trick's back end can fetch outside pages |

### 7.9 Pana from chat

| Feature | What it will do |
|---|---|
| Sort stickies | Pana groups selected stickies into themed clusters. |
| Build a flowchart | Pana draws a flow from a description in words. |
| Rewrite and translate | Pana rewrites, shortens or translates the text of selected objects. |

### 7.10 Devices and access for everyone

| Feature | What it will do |
|---|---|
| Tablet editing | The full editor with touch on a tablet. |
| Finger and stylus drawing | Pen and highlighter with a finger or a stylus. |
| Touch undo and redo | Two-finger tap to undo, three-finger tap to redo. |
| Screen reader support | Board content can be read and moved through with a screen reader. |
| Keyboard-only creation | Create a sticky and its neighbours without a mouse. |

## 8. Phase 3: moving over from FigJam by hand

There is no automatic import from FigJam, and Pizarra does not connect to the Figma API. Juan decided this on 4 Dec 2026. People rebuild the boards they still need. Phase 3 is the set of aids that make this quick, so that the subscription can be cancelled.

| Aid | What it will do |
|---|---|
| Paste a list as stickies | Paste several lines of text and get one sticky per line, laid out in a grid (proposed). |
| Templates for our common boards | The team's recurring FigJam boards are rebuilt once as Pizarra templates. |
| Pana lays out a board from what you give it | Give Pana a list, a document or a CSV of stickies you exported from FigJam yourself, and it builds the sections and stickies. |
| A moving-over checklist | A short list per person: which boards to keep, which to rebuild, which to export to PDF as an archive and leave behind. |

What will not move: comments, vote results, stamps and who wrote what. Old boards that are only needed as a record are exported from FigJam to PDF before the subscription ends.

## 9. Not planned

| Feature | Why not |
|---|---|
| Automatic import from FigJam, and any Figma API connection | Decided on 4 Dec 2026. Also, the API does not return stamps, code blocks, highlighter strokes or media, and FigJam-only seats get about 20 file reads per month. |
| Public links, open sessions, anonymous visitors, password links | Pana has no public route. Guests need their own Pana. This is an ask to the platform team, not something the trick can do. |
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
| Community templates and publishing | Pizarra is internal. |
| Integrations: Meet, Zoom, Teams, Slack, Jira, Asana, GitHub | Out of scope. Pana can pass results to other tools from chat. |
| Embed a board in another site | No public route. |
| Billing, seats, admin controls | Not a product to sell. |
| Desktop app, separate mobile app | Pizarra lives inside Pana. |
| SVG export, Mermaid paste | Little use. "Build a flowchart" through Pana covers the second. (proposed) |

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
| Delete | MVP |
| Copy, paste, duplicate, Alt-drag | MVP |
| Undo and redo | MVP |
| Layer order: bring to front, send to back | MVP |
| Keyboard shortcuts | MVP |
| Autosave | MVP |
| Align | 2 |
| Tidy up | 2 |
| Adjust spacing and swap after tidy up | 2 |
| Group and ungroup | 2 |
| Rotate, flip | 2 |
| Find and replace | 2 |
| Pages, move to page, link to page | 2 |
| Quick actions | 2 |
| Version history, named versions, restore | 2 |
| Show or hide other people's cursors | 2 |
| Preferences (right-click pan, wheel zoom) | 2 † |
| Copy and paste across files | 2 † |
| Copy and paste across devices | No † |
| Shortcuts help panel | 2 † |

### Sticky notes

| FigJam feature | Phase |
|---|---|
| Create a sticky, type at once | MVP |
| Preset colours, last colour remembered | MVP |
| Square and wide formats | MVP |
| Height grows with text | MVP |
| Author name and toggle | MVP |
| Quick-add neighbour (hover plus, Ctrl or Cmd plus Enter) | MVP |
| Bold, bullets, links in stickies | MVP |
| Stamps attach to stickies | MVP |
| Bulk recolour of a selection | MVP † |
| Strikethrough, numbered lists in stickies | 2 |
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
| Quick-add connected shape | MVP |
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
| Numbered lists, indent | 2 |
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

### Connectors and drawing

| FigJam feature | Phase |
|---|---|
| Arrow tool | MVP |
| Ends attach and follow | MVP |
| Attach dots while dragging | MVP |
| Free, unattached ends | MVP |
| Straight and elbow | MVP |
| Label on the arrow | MVP |
| Marker (pen), few colours, two widths | MVP |
| Stroke smoothing | MVP |
| Curved connectors | 2 |
| End-point styles | 2 |
| Dashed and thick lines | 2 |
| Editable bends | 2 |
| Drag an arrow out of a shape | 2 |
| Bulk restyle of connectors | 2 † |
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
| Contents move with it | MVP |
| Colour | MVP |
| Hide and reveal | MVP |
| Lock all | MVP |
| Link to a section | 2 |
| Lock background only | 2 † |
| Delete the section, keep the contents | 2 † |
| Template button on a new section | 2 † |
| Set as thumbnail | No † |
| Image as background | 2 |

### Tables, mind maps, media

| FigJam feature | Phase |
|---|---|
| Tables: create, rows, columns, cell colour, merge, formatting | 2 |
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
| Stamps: thumbs up, thumbs down, star, question | MVP |
| Check stamp, own-initial stamp | MVP (ours; FigJam uses a face photo) |
| Hover shows who placed it | MVP |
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
| Votes only on objects | MVP |
| Timer: set, start, pause, add a minute, stop | MVP |
| End-of-timer signal | MVP |
| Spotlight (present, follow with opt-out) | MVP |
| Follow by avatar | MVP |
| Presence avatars | MVP |
| Hide and reveal content, lock content | MVP |
| Laser pointer | MVP (ours; not in FigJam) |
| Fullscreen | MVP (ours) |
| Facilitator role | MVP (ours; not in FigJam) |
| Vote with any stamp | 2 |
| Results history, who voted for what | 2 |
| Ask to spotlight someone | 2 |
| Timer music | No |
| Open sessions, visitor nicknames | No |
| Audio call, closed captions | No |

### Templates, import, export

| FigJam feature | Phase |
|---|---|
| Template picker on a new board | MVP |
| Insert a template onto a board | MVP |
| Your own templates | MVP |
| Duplicate a board | MVP |
| Export to PDF: board, selection | MVP |
| Export one section, one page per section | MVP (ours) |
| Template search and categories | 2 |
| More templates | 2 |
| Export to PNG and JPG | 2 |
| Stickies to CSV, tables to CSV | 2 |
| Paste several lines as stickies | 3 |
| Import from Miro, Mural, Lucid, Jamboard by PDF | No † |
| Community files, publishing templates | No |
| SVG export | No |

### Sharing, files, admin

| FigJam feature | Phase |
|---|---|
| Invite by email | MVP |
| View and edit permissions | MVP (four roles) |
| File list, rename, new board | MVP |
| Ask to edit | 2 † |
| Folders, teams, starred boards, board search | 2 † |
| Anyone with the link, passwords | No |
| Embed a board elsewhere | No |
| Seats, plans, admin controls | No |

### AI

| FigJam feature | Phase |
|---|---|
| Summarise stickies | MVP, through Pana in chat |
| Generate a board from a prompt | MVP for templates and lists of stickies, through Pana; 2 for flowcharts |
| Sort stickies by theme | 2, through Pana |
| Rewrite, translate, shorten text | 2, through Pana |
| Agent panel and AI buttons inside the board | No |
| Board to a slide deck, board to a spec document | No † |
| Jambot widget | No |

### Devices, access, integrations

| FigJam feature | Phase |
|---|---|
| Phone: view, stickies, stamps, follow, timer | MVP |
| Phone: voting | MVP |
| Keyboard use of toolbar and dialogs | MVP |
| Contrast-checked colours | MVP |
| Two languages, two themes | MVP (ours) |
| Tablet editing, stylus drawing, touch undo | 2 |
| Screen reader mode, keyboard-only creation | 2 |
| Alt text for images | 2 |
| Meet, Zoom, Teams, Slack, Jira, Asana, GitHub | No |
| Figma Design and Slides exchange | No |
| Desktop app, mobile app | No |
| REST API, plugin API, MCP server | No † |

## 11. What we do not know yet

### Platform facts not yet tested on Pana

| # | Fact | Features that depend on it | If it fails |
|---|---|---|---|
| 1 | A trick can go fullscreen | Fullscreen, and so every workshop with guests who have no Pana | Use Pana's "Expand" button. If that is not enough, stop and ask the platform team. Project gate. |
| 2 | Which keyboard keys reach the trick | Tool shortcuts, Space-drag, undo and redo keys | Use other keys, or buttons only. |
| 3 | A trick can read the clipboard on paste | Paste from other apps; Phase 3 "paste a list as stickies" | Paste only works inside Pizarra; lists go through Pana in chat. |
| 4 | A trick can play a sound | Timer sound at zero | The timer flashes only. |
| 5 | Pana gives the caller's name, not only the email | Names on cursors, stickies and stamps | Names are typed in the members panel. |
| 6 | Asking for news once a second holds with about 20 people on the host's Pana | Live changes, cursors, laser | Guests get follow mode only, and updates slow down. Project gate. |
| 7 | A trick can store and serve image files, and how large | Images, image as section background | Images stay out. |
| 8 | A trick's back end can fetch outside web pages | Link preview cards | A pasted address stays a plain link. |
| 9 | How a trick can notify a person | Mentions, comment notifications | People only see mentions when they open the board. |
| 10 | How much storage a trick may use | Version history, images | Fewer snapshots, smaller limits. |

### Details the writer filled in (marked "proposed")

Juan did not decide these in the session. Each is a default that can be changed.

- Editors can present and use the laser. Facilitators can rename and duplicate a board.
- Zoom range is 10% to 400%.
- Deleting a section deletes its contents. Locking a section locks its contents.
- A shape grows in height when its text does not fit.
- Viewers' cursors are shown.
- Duplicating a board does not copy its members.
- Changes made while the host is offline wait in the browser and are sent later.
- A person may place more than one vote on the same object. After the reveal only counts show, not who voted.
- The timer's default is 3 minutes.
- Starting to present takes over from the current presenter.
- PDF export leaves hidden sections out unless a box is ticked.
- "Paste a list as stickies" belongs to Phase 3.
- Every item marked † in section 10.

### Open questions

- How many sticky and shape colours the palette has, and which design system tint tokens they use.
- The exact fonts. Earlier notes name Zodiak, Inter and JetBrains Mono; the design system's Type tokens are the source and have not been read in detail.
- Whether Ramírez's side agrees with "no importer, move by hand". They proposed the Figma API import and offered to own it.
- Who builds what, if the build is shared with Ramírez's side.
- The name Pizarra must be checked for trademarks before it is shared outside the team.

## 12. Removed documents and what is still to write

### What was removed

On 4 Dec 2026 three files were removed from `docs/`. They described a smaller Pizarra and disagreed with this document.

| Removed file | What it was |
|---|---|
| `pizarra-spec.md` | The old scope: a fixed v1 with no images, no comments and PDF only. It also held the technical design. |
| `pizarra-prompts.md` | Fifteen build prompts for Pana, written for the old v1. |
| `pizarra-features.md` | A short overview with three tiers that no longer match the phases. |

They are still in the repo's git history, in commit `0e01ff9` and earlier.

### What they held that this document does not

This document says what Pizarra does for the person using it. The removed files also said how to build it. That part now exists only in git history and must be written again for the new scope before the build starts:

- **Technical design.** The data model, the one `sync` call and its polling times, the list of queries and events, and the presence file.
- **Build rules.** Plain HTML and JS modules with no build step, Canvas 2D, all strings in English and Spanish files, a sync handler that does not start Python, a role check on every call, payloads under 2 MB, each change saved through Backstage.
- **Build prompts.** One prompt per step for Pana, each with a "Done when" line. The old ones do not match the MVP in section 6. New ones are needed for the MVP, Phase 2 and Phase 3, and each one with a screen should name the design system components from section 5.
- **The two gates.** Fullscreen and the load test. They are kept here, in section 11, items 1 and 6.

### Pana's Notepad

- Pana's Notepad still holds `notes/pizarra-spec.md` and `notes/pizarra-prompts.md`, the old versions. Removing the files here does not remove them there. Until Juan replaces or deletes them, Pana would build the old v1 from them.
- This document is not in the Notepad yet.

## 13. Sources

- The six FigJam tutorial video transcripts in `docs/research/figjam-videos/`.
- Figma's help centre, product pages and developer documentation, read on 4 Dec 2026. FigJam changes often; plan limits and AI features in particular may have moved since.
- The Design System trick on Juan's Pana, read on 4 Dec 2026.
- `pana-platform.md` for every platform fact.
- Juan's decisions in the session of 4 Dec 2026.
