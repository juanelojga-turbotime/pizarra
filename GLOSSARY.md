# Whiteboard

Whiteboard is a collaborative whiteboard trick for Pana. Teams use it for internal work and client workshops in place of FigJam.

It was called **Pizarra** until 9 Dec 2026. _Avoid_: Pizarra (except in the trick id `com.turbo.pizarra`, which stays so installs and their boards carry on). In the Spanish interface a **Board** is a _tablero_, never a _pizarra_.

## Language

### Boards and what is on them

**Board**:
One whiteboard: an endless canvas that holds **Elements**. It lives on its **Host**'s Pana.
_Avoid_: Canvas (for the whole board), file, document, page

**Element**:
One thing placed on a **Board**, such as a sticky, a shape, a text box, an **Arrow**, a table or a section. A table is one Element; its cells are not Elements of their own.
_Avoid_: Object, item, node

**Arrow**:
An **Element** that is a line from one end to another. Each end is either attached to another **Element** or left free on the **Board**.
_Avoid_: Connector, line, link

**Quick-add**:
Adding a new, empty **Element** of the same kind beside a sticky or shape, from the plus on one of its sides, joined to it by an **Arrow**. Dragging from the plus onto another Element draws only the Arrow. Only the plus on the side nearest the pointer shows.
_Avoid_: Neighbour sticky (it is not only stickies, and it has an Arrow), clone

**Section**:
An **Element** that is a named, coloured frame marking an area of the **Board**. A Section does not own anything: an Element is **in** a Section only while its centre lies inside the frame. Locking or deleting a Section affects the frame alone.
_Avoid_: Frame (as the Element's name), group (a **Group** is a set of people, never a Section), container, area

**Lock**:
A lasting mark that an **Admin**, the **Owner** or an **Editor** puts on an **Element** so nobody can move, change or delete it until one of them unlocks it.
_Avoid_: Freeze, pin, protect

**Selection lock**:
A short hold on an **Element** while one person has it selected. Others see a border in that person's colour with their name, and cannot select, move, change or delete the Element meanwhile. Selecting anything inside a table holds the whole table. It is never set by hand and is never called just "lock".
_Avoid_: Lock (alone), text lock (the earlier, text-only idea it replaced on 7 Dec 2026), editing lock, claim

**Alignment guide**:
The thin blue line or measure shown while an **Element** is moved or resized, when it **snaps**: lines up exactly with the edge or centre of a nearby Element, sits at an equal gap in a row or column, or takes a neighbour's width or height. At most one shows on each axis. To **snap** is the jump that lines it up; Ctrl or Cmd held turns it off.
_Avoid_: Smart guide, snap line, ruler, grid snap (Whiteboard does not snap to the dot grid)

**Board card**:
One **Board**'s entry in the board list: its **Thumbnail**, its name, when it last changed, its other **Members** and your **Role**.
_Avoid_: Tile, row, item

**Thumbnail**:
The stored drawing of a whole **Board**, always in the light theme, shown on its **Board card**. It belongs to one **Board version**; once the Board changes after it, the Thumbnail is out of date until it is drawn again.
_Avoid_: Picture, tile, preview, cover, image

### People

**Host**:
The person who hosts Whiteboard: it is installed on the Host's Pana, every **Board** lives there, and everyone else reaches it through a share the Host makes in Pana. There is exactly one Host, and nobody can remove them. Only the Host shares Whiteboard with a person's Pana, because Pana does that, not Whiteboard. The Host sees and manages every Board and also holds every power of an **Admin**. The machine is "the Host's Pana", never the Host. The person was called Host owner until 10 Dec 2026.
_Avoid_: Host owner (the old name), owner (alone, which is about a Board), server, root

**Admin**:
A person whom the **Host** marked as Admin. Only the Host marks and unmarks Admins. An Admin sees and manages every **Board** without being added: opens it, changes who has access to it, renames, duplicates, deletes and restores it. That is all an Admin has beyond everyone else. Admin comes with the Host's Whiteboard, not with a Board. Narrowed 10 Dec 2026.
_Avoid_: Host (for an Admin), superuser, root

**Collaborator**:
A person other than the **Host** who reaches the Host's Whiteboard from their own Pana, because the Host shared Whiteboard with them in Pana. A Collaborator may also be an **Admin**. A Collaborator may have access to no **Board** yet. Called Guest until 10 Dec 2026.
_Avoid_: Guest (the old name), visitor, external user

**People**:
The people Whiteboard knows on the **Host**'s Pana: every **Collaborator** who has opened it, plus anyone from the Host's Circle whom someone picked for a **Board** or a **Group** before their first visit. That person gets access on their first visit, once the Host has shared Whiteboard with them in Pana. Only the Host removes a person from People. They lose access to every **Board**, and the Host becomes **Owner** of the Boards they owned. Each person is known by their Pana user, never by a typed email. Nobody types their own name: a person gets their Circle name, or a name made from their email. The email is only a hidden key that matches a person added from the Circle on their first visit; after that Whiteboard knows them by their Pana user and a Whiteboard person id. The interface shows names; only the Host's People dialog shows an email, as a second line. **Owners** pick people from this list by name. Redefined 10 Dec 2026.
_Avoid_: Users, contacts, directory, team

**Group**:
A named set of people from **People** on the **Host**'s Pana, for example "Design" or "Client X workshop". Only the Host creates, renames and deletes Groups and decides who is in them. A person can be in several Groups, or in none. A **Board** belongs to one Group at most. Everyone in that Group has access to the Board while they stay in it, always as **Editor** ("can edit"; since 11 Dec 2026, Juan decided: there is no "can view" for a Group). A Group has no powers of its own and no managers. Redefined 10 Dec 2026: Group managers and Access requests are gone.
_Avoid_: Team, space, workspace, folder, list, Section, and "group" for elements that move together (FigJam's "Group and ungroup", Phase 2: say "grouping elements")

**Member**:
A person from **People** who has access to one given **Board**, with a **Role**: the Owner, a person the Board gives a row of their own, or someone in the Board's **Group**. When a person has both their own row and the Group's access, their own row decides their Role. Being a Member is shown under "Who has access".
_Avoid_: Participant, collaborator (which means a person the Host shared Whiteboard with), user

**Role**:
What a **Member** may do on one **Board**: **Owner**, **Editor** ("can edit") or **Viewer** ("can view"). The Owner can always edit. A Board gives its **Group** Editor, always. The same person can hold different Roles on different Boards.
_Avoid_: Permission, access level

**Owner**:
The one **Member** who runs a **Board**: the person who created it. Each Board has exactly one Owner, and ownership is never handed over. The only exception: when the **Host** removes the Owner from Whiteboard, the Host becomes the Owner. The Owner changes the content, decides who has access and with which **Role**, and renames, duplicates, deletes and restores the Board. The Host and **Admins** can do all of this on every Board without being its Owner. Simplified 10 Dec 2026.
_Avoid_: Creator, host, admin

**Editor**:
A **Member** who may change the content of a **Board**, but not who has access to it, its name or whether it exists. A Board can have any number of Editors.
_Avoid_: Admin, owner, facilitator, collaborator

**Viewer**:
A **Member** who may see the **Board** live but not change it.
_Avoid_: Reader, spectator, observer

### Working together and releases

**Voting round**:
A time on one **Board** when everyone on it places a set number of **Votes** on the **Elements** they prefer. Only one runs per Board at a time. While it runs, nobody changes the Board, Panas included: people can only place and take back Votes. Totals stay hidden until it ends. It may have a time limit (3 minutes unless changed); then it ends by itself at zero. It also ends by itself 10 seconds after everyone on the Board has used all their Votes. The Element or Elements with the most Votes are its winners. Only the person who started it ends it early ("End for all"); the Owner, the Host or an Admin only when that person has left the Board.
_Avoid_: Poll, session (alone), voting session

**Past votes**:
The **Voting rounds** that ended on one **Board**, the last 50, each kept with its totals (never who voted). One of them at a time can have its results on the Board.
_Avoid_: Vote history, archive, old polls

**Vote**:
One mark a person places on a sticky, shape or text box during a **Voting round**. Only its voter sees it while the round runs; afterwards only totals show, never who voted. Panas do not vote.
_Avoid_: Dot, stamp, like

**Board version**:
A number that goes up by one each time a batch of changes is saved to a **Board**, however many changes the batch holds. Every **Element** carries the Board version at which it last changed. Always say "Board version", never "version" alone.
_Avoid_: Version (alone), revision, sequence

**Release**:
One published version of Whiteboard's own code, which every **Collaborator** uses through the **Host**'s copy.
_Avoid_: Version (alone), build, deploy
