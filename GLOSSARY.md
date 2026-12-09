# Pizarra

Pizarra is a collaborative whiteboard trick for Pana. Teams use it for internal work and client workshops in place of FigJam.

## Language

### Boards and what is on them

**Board**:
One whiteboard: an endless canvas that holds **Elements**. It lives on its **Host**'s Pana.
_Avoid_: Canvas (for the whole board), file, document

**Page**:
One endless canvas inside a **Board**, with its own **Elements**. A Board holds one or more **Pages**; its name, **Owner** and **Members** apply to every Page in it. A Page may have a name and a date. Planned for Phase 2 (proposal of 9 Dec 2026).
_Avoid_: Meeting, tab, sheet, version (alone)

**Layout**:
The locked **Elements** of a **Page**: what a new Page copies when it starts from that Page's layout. An unlocked **Arrow** comes along when it is attached to a copied Element and its other end is attached to one too or left free.
_Avoid_: Template, skeleton, structure, frame

**Element**:
One thing placed on a **Board**, such as a sticky, a shape, a text box, an **Arrow**, a table or a section. A table is one Element; its cells are not Elements of their own.
_Avoid_: Object, item, node

**Arrow**:
An **Element** that is a line from one end to another. Each end is either attached to another **Element** or left free on the **Board**.
_Avoid_: Connector, line, link

**Section**:
An **Element** that is a named, coloured frame marking an area of the **Board**. A Section does not own anything: an Element is **in** a Section only while its centre lies inside the frame. Locking or deleting a Section affects the frame alone.
_Avoid_: Frame (as the Element's name), group, container, area

**Lock**:
A lasting mark that the **Admin**, the **Owner** or an **Editor** puts on an **Element** so nobody can move, change or delete it until one of them unlocks it.
_Avoid_: Freeze, pin, protect

**Selection lock**:
A short hold on an **Element** while one person has it selected. Others see a border in that person's colour with their name, and cannot select, move, change or delete the Element meanwhile. Selecting anything inside a table holds the whole table. It is never set by hand and is never called just "lock".
_Avoid_: Lock (alone), text lock (the earlier, text-only idea it replaced on 7 Dec 2026), editing lock, claim

### People

**Host**:
The Pana that holds the **Boards** and serves Pizarra to everyone on them. For a team it is one company Pana, not an employee's. A person working alone is their own Host.
_Avoid_: Owner, server

**Admin**:
The person who runs the **Host**'s Pana. The Admin is above everyone: on every **Board** without being added, cannot be removed, and can see and manage every Board. The Admin alone shares Pizarra with a person's Pana, keeps the **People** list and decides who is a **Manager**. Admin is not a **Role**: it comes with the Host, not with a Board.
_Avoid_: Host (for the person), owner, root

**Guest**:
A person other than the **Admin** who reaches the **Host**'s Pizarra from their own Pana, because the Admin shared Pizarra with them. A Guest may be a **Member** of no Board yet.
_Avoid_: Visitor, collaborator, external user

**People**:
The list, kept by the **Admin** on the **Host**, of the people whose Pana can use the Host's Pizarra. A person joins it on their first visit, or earlier when the Admin adds them from the Host's Circle. Each person is known by their Pana user, never by a typed email. Nobody types their own name: a person gets their Circle name, or a name made from their email. The email is only a hidden key that matches a person added from the Circle on their first visit; after that Pizarra knows them by their Pana user and a Pizarra person id. The interface shows names; only the Admin's People list shows an email, as a second line. **Owners** pick **Members** from this list by name.
_Avoid_: Users, contacts, directory, team

**Manager**:
A person on the **People** list whom the **Admin** allowed to manage boards: create **Boards**, own them and add **Members** to them. A Manager sees the Boards they own and the ones they are a Member of, nothing else.
_Avoid_: Creator, editor, admin, board admin

**Manager request**:
A person on the **People** list who is not a **Manager** asking the **Admin** to make them one ("Ask to make boards"). It waits on their row in People until the Admin turns on Manager or dismisses it. Added 9 Dec 2026 (issue #66).
_Avoid_: Access request, upgrade, permission request

**Member**:
A person from the **People** list who has a **Role** on one given **Board**.
_Avoid_: Participant, collaborator, user

**Role**:
What a **Member** may do on one **Board**: **Owner**, **Editor** or **Viewer**. The same person can hold different Roles on different Boards.
_Avoid_: Permission, access level

**Owner**:
The one **Member** who runs a **Board**: the **Manager** who created it, or the Manager to whom it was handed. The Owner changes the content, adds and removes Members, changes their Roles, and renames, duplicates, deletes and restores the Board. Each Board has exactly one Owner.
_Avoid_: Creator, host, admin

**Editor**:
A **Member** who may change the content of a **Board**, but not its Members, its name or whether it exists. A Board can have any number of Editors.
_Avoid_: Admin, owner, facilitator, collaborator

**Viewer**:
A **Member** who may see the **Board** live but not change it.
_Avoid_: Reader, spectator, observer

### Working together and releases

**Voting round**:
A time on one **Board** when everyone on it places a set number of **Votes** on the **Elements** they prefer. Only one runs per Board at a time. Totals stay hidden until it ends. It may have a time limit (3 minutes unless changed); then it ends by itself at zero.
_Avoid_: Poll, session (alone), voting session

**Vote**:
One mark a person places on a sticky, shape or text box during a **Voting round**. Only its voter sees it while the round runs; afterwards only totals show, never who voted. Panas do not vote.
_Avoid_: Dot, stamp, like

**Board version**:
A number that goes up by one each time a batch of changes is saved to a **Board**, however many changes the batch holds. Every **Element** carries the Board version at which it last changed. Always say "Board version", never "version" alone.
_Avoid_: Version (alone), revision, sequence

**Release**:
One published version of Pizarra's own code, which every **Guest** uses through the **Host**'s copy.
_Avoid_: Version (alone), build, deploy
