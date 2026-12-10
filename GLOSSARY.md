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

**Board card**:
One **Board**'s entry in the board list: its **Thumbnail**, its name, when it last changed, its other **Members** and your **Role**.
_Avoid_: Tile, row, item

**Thumbnail**:
The stored drawing of a whole **Board**, always in the light theme, shown on its **Board card**. It belongs to one **Board version**; once the Board changes after it, the Thumbnail is out of date until it is drawn again.
_Avoid_: Picture, tile, preview, cover, image

### People

**Host**:
The Pana that holds the **Boards** and serves Whiteboard to everyone on them. For a team it is one company Pana, not an employee's. A person working alone is their own Host.
_Avoid_: Owner, server

**Host owner**:
The person who runs the **Host**'s Pana. The Host owner is always an **Admin**, is not on the **People** list, and can never be unmarked or removed. Only the Host owner shares Whiteboard with a person's Pana, because Pana does that, not Whiteboard. A **Board** whose **Owner** leaves goes to the Host owner. Added 9 Dec 2026 (issue #122).
_Avoid_: Owner (alone, which is a **Role**), host (for the person), root

**Admin**:
The **Host owner**, or a person on the **People** list whom an Admin marked as Admin. There can be several Admins. An Admin is above everyone: on every **Board** without being added, and can see and manage every Board in every **Group**. An Admin keeps the People list, adds people from the Host's Circle, creates the Groups, puts people in them and takes them out, and marks and unmarks other Admins. Any Admin can unmark or remove another Admin, but never the Host owner. Admin is not a **Role**: it comes with the Host, not with a Board. Several Admins since 9 Dec 2026 (issue #122).
_Avoid_: Host (for the person), superuser, root

**Guest**:
A person other than the **Host owner** who reaches the **Host**'s Whiteboard from their own Pana, because the Host owner shared Whiteboard with them. A Guest may also be an **Admin**. A Guest may be a **Member** of no Board yet.
_Avoid_: Visitor, collaborator, external user

**People**:
The list, kept by the **Admins** on the **Host**, of the people whose Pana can use the Host's Whiteboard. A person joins it on their first visit, or earlier when an **Owner** or an Admin adds them to a Board from the Host's Circle; they still cannot open Whiteboard until the **Host owner** shares it with them in Pana. Each person is known by their Pana user, never by a typed email. Nobody types their own name: a person gets their Circle name, or a name made from their email. The email is only a hidden key that matches a person added from the Circle on their first visit; after that Whiteboard knows them by their Pana user and a Whiteboard person id. The interface shows names; only an Admin's People list shows an email, as a second line. **Owners** pick **Members** from this list by name.
_Avoid_: Users, contacts, directory, team

**Group**:
A named set of people from the **People** list on the **Host**, for example "Design" or "Client X workshop". Every **Board** belongs to exactly one Group: the one it was created in. Only an **Admin** creates, renames and deletes Groups. A person can be in several Groups, or in none. Every Group lives on the one Host; Groups keep client boards apart inside it. A person in a Group is a **Group member**. A Group has no roles of its own. Added 9 Dec 2026 (issue #73); Group managers removed 10 Dec 2026 (issue #163).
_Avoid_: Team, space, workspace, folder, Section, and "group" for elements that move together (FigJam's "Group and ungroup", Phase 2: say "grouping elements")

**Group member**:
A person who is in a **Group**. A Group member may create **Boards** in that Group and becomes their **Owner**. A Group member sees every Board in the Group that is not a **Private board**, and may view it as a **Viewer** would without being a **Member** of it; to change it they must be added as a Member. A person in no Group cannot create Boards, but can still be added to Boards as a Member.
_Avoid_: Member (alone, which means a person with a **Role** on a Board), participant, Group manager and Manager (a role inside a Group, from 9 to 10 Dec 2026; removed by issue #163)

**Private board**:
A **Board** that its **Owner** has hidden from the rest of its **Group**: only its **Members** and the **Admins** see it. A new Board is not private until its Owner makes it so.
_Avoid_: Hidden, secret, locked (see **Lock**), personal board

**Access request**:
A person on the **People** list who is in no **Group** asking to be added to one ("Ask for access"), with an optional short note. It waits in People, where every **Admin** sees it, until an Admin adds the person to a Group or dismisses it. It replaced the Manager request of issue #66 on 9 Dec 2026 (issue #81); only Admins answer it since 10 Dec 2026 (issue #163).
_Avoid_: Manager request (the old name), upgrade, permission request, invitation

**Member**:
A person from the **People** list who has a **Role** on one given **Board**.
_Avoid_: Participant, collaborator, user

**Role**:
What a **Member** may do on one **Board**: **Owner**, **Editor** or **Viewer**. The same person can hold different Roles on different Boards.
_Avoid_: Permission, access level

**Owner**:
The one **Member** who runs a **Board**: the **Group member** who created it, or any Member to whom it was handed, who need not be in the Board's **Group**. When an Owner who is in the Board's Group is taken out of it, or any Owner is removed from the **People** list, the Board goes to the **Host owner** and stays in its Group. The Owner changes the content, adds and removes Members, changes their Roles, makes the Board a **Private board** or not, and renames, duplicates, deletes and restores the Board. Each Board has exactly one Owner.
_Avoid_: Creator, host, admin

**Editor**:
A **Member** who may change the content of a **Board**, but not its Members, its name or whether it exists. A Board can have any number of Editors.
_Avoid_: Admin, owner, facilitator, collaborator

**Viewer**:
A **Member** who may see the **Board** live but not change it.
_Avoid_: Reader, spectator, observer

### Working together and releases

**Voting round**:
A time on one **Board** when everyone on it places a set number of **Votes** on the **Elements** they prefer. Only one runs per Board at a time. Totals stay hidden until it ends. It may have a time limit (3 minutes unless changed); then it ends by itself at zero. It also ends by itself 10 seconds after everyone on the Board has used all their Votes. The Element or Elements with the most Votes are its winners.
_Avoid_: Poll, session (alone), voting session

**Vote**:
One mark a person places on a sticky, shape or text box during a **Voting round**. Only its voter sees it while the round runs; afterwards only totals show, never who voted. Panas do not vote.
_Avoid_: Dot, stamp, like

**Board version**:
A number that goes up by one each time a batch of changes is saved to a **Board**, however many changes the batch holds. Every **Element** carries the Board version at which it last changed. Always say "Board version", never "version" alone.
_Avoid_: Version (alone), revision, sequence

**Release**:
One published version of Whiteboard's own code, which every **Guest** uses through the **Host**'s copy.
_Avoid_: Version (alone), build, deploy
