# Pizarra

Pizarra is a collaborative whiteboard trick for Pana. Teams use it for internal work and client workshops in place of FigJam.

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

**Section**:
An **Element** that is a named, coloured frame marking an area of the **Board**. A Section does not own anything: an Element is **in** a Section only while its centre lies inside the frame. Locking or deleting a Section affects the frame alone.
_Avoid_: Frame (as the Element's name), group, container, area

**Lock**:
A lasting mark an **Editor** puts on an **Element** so nobody can move, change or delete it until an Editor unlocks it.
_Avoid_: Freeze, pin, protect

**Text lock**:
A short hold on the text of one **Element**, or one table cell, while one person is typing in it. Others cannot change that text meanwhile, but they can still move the Element. It is never set by hand and is never called just "lock".
_Avoid_: Lock (alone), editing lock, claim

### People

**Host**:
The person whose Pana holds the **Boards**. The Host is a **Member** of every one of their Boards, always as an **Editor**.
_Avoid_: Owner, admin

**Guest**:
A person other than the **Host** who reaches the Host's Pizarra from their own Pana. A Guest may be a **Member** of no Board yet.
_Avoid_: Visitor, collaborator, external user

**Member**:
A person who has a **Role** on one given **Board**. A Member added by email cannot get in until the **Host** has also shared Pizarra with them.
_Avoid_: Participant, collaborator, user

**Role**:
What a **Member** may do on one **Board**: **Editor** or **Viewer**. The same person can hold different Roles on different Boards.
_Avoid_: Permission, access level

**Editor**:
A **Member** who may change the **Board**, its content and its Members. All Editors have the same rights.
_Avoid_: Admin, owner, facilitator

**Viewer**:
A **Member** who may see the **Board** live but not change it.
_Avoid_: Reader, spectator, observer

### Working together and releases

**Board version**:
A number that goes up by one each time a batch of changes is saved to a **Board**, however many changes the batch holds. Every **Element** carries the Board version at which it last changed. Always say "Board version", never "version" alone.
_Avoid_: Version (alone), revision, sequence

**Release**:
One published version of Pizarra's own code, which every **Guest** uses through the **Host**'s copy.
_Avoid_: Version (alone), build, deploy
