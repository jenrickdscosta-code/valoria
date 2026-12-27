# VALORIA CRAFTING FEATURE SPEC

## Overview
Implement Minecraft-style crafting system with:
- 9-slot hotbar (indices 0-8)
- First-person hand mesh (punching action)
- Press 'E' to open inventory (exits pointer lock)
- Crafting menu with 3x3 grid showing recipes
- Recipes: wood → planks → crafting table, etc.
- Tree chopping: punch trees to get wood
- All items/recipes follow Minecraft patterns

## Files to modify
- `crafting.js`: new file (logic, recipes, hotbar, inventory)
- `index.html`: UI (hotbar, inventory overlay, crafting menu, CSS)
- `game.js`: hand mesh, tree-punch raycast, E-key inventory toggle
- `world.js`: expose tree positions for punch detection
- `voxels.js`: verify texture loading (stone/wood already done)

## API Contracts
### `window.CRAFTING` (exposed by crafting.js)
- `items`: array of item definitions {name, texture, count, stackSize}
- `recipes`: array of recipe objects {input, output, resultCount, resultStackSize}
- `hotbar`: array of 9 slot indices (0-8) containing item indices
- `inventory`: array of {itemIndex, count} representing inventory slots
- `handMesh`: THREE.Mesh (first-person hand)
- `punchTree()`: method to punch trees (raycast from camera)
- `placeCraftingTable()`: method to place crafting table in world
- `toggleInventory()`: opens/closes inventory (called by E key)
- `onInventoryOpen()`: callback when inventory opens
- `onInventoryClose()`: callback when inventory closes

### `window.VAL` (exposed by world.js)
- `treeSpots`: array of tree trunk positions {x, z, y} for punch detection
- `isTreeAt(x, z)`: function returning true if tree trunk exists at position

## Implementation Requirements
### 1. Hotbar System
- 9 slots (indices 0-8)
- `selectedSlot`: currently selected slot (0-8)
- Items can be moved between slots
- Clicking a slot selects it
- Hotbar updates when crafting or chopping

### 2. Inventory System
- Opens when pressing 'E' (only when pointer locked)
- Shows hotbar at top (9 slots)
- Shows inventory grid below (3x3 crafting grid + regular slots)
- Crafting: player selects recipe, places ingredients in grid, clicks "Craft" button
- Results added to inventory (or hotbar if space)

### 3. Tree Punching
- Hand mesh positioned in front of camera, follows camera rotation
- Punching: while pointer locked, clicking left mouse button performs raycast
- Raycast origin: camera position, direction: forward (camera yaw)
- Distance: 3-5 units
- If ray hits a tree trunk within trunk height range, tree is "chopped":
  - Remove tree from world (remove from treeSpots)
  - Add 1 wood to hotbar slot 0 (or add to inventory)
  - Play punch sound

### 4. Crafting Recipes (Minecraft-style)
Define these recipes:
1. wood x2 → plank x4
2. plank x4 + wood x2 → crafting_table x1 (sticks = wood)
3. cobblestone x8 → stone x4
4. plank x1 + cobblestone x1 → stone x1 (optional)
4. plank x3 + stick x1 → crafting table? No, stick = wood. Keep it simple.

### 5. Tree Management
- Trees are InstancedMesh in world.js
- Need to expose tree positions for punch detection
- `VAL.treeSpots`: array of {x, z, y} positions of tree trunks
- `VAL.isTreeAt(x, z)`: returns true if tree exists at position

### 6. UI Requirements
- Hotbar: 9 slots at bottom of screen (CSS grid)
- Inventory overlay: opens with E, shows:
  - Hotbar (9 slots)
  - 3x3 crafting grid (click to place items)
  - "Craft" button
  - Result preview
- Crafting menu: shows recipe list with images

## Technical Notes
- Use existing texture pipeline (voxels.js) for new item textures
- Hand mesh: simple procedural mesh (box arms, cone head)
- Punch raycast: use THREE.Raycaster from camera position
- E key: toggle inventory (requires pointer lock)
- Inventory state: separate from hotbar; hotbar is part of inventory UI

## Subagent Assignment (10 total)
- **Agent 1**: `crafting.js` logic (recipes, hotbar, inventory, crafting grid)
- **Agent 2**: `index.html` UI (hotbar, inventory overlay, CSS)
- **Agent 3**: `game.js` hand mesh and punch raycast integration
- **Agent 4**: `world.js` tree positions exposure (treeSpots, isTreeAt)
- **Agent 5**: texture creation (plank, cobblestone, crafting_table) using PIL
- **Agent 6**: texture wiring (update voxel materials to use new textures)
- **Agent 6**: (duplicate - split) `index.html` CSS refinement
- **Agent 7**: `game.js` E-key inventory toggle and pointer lock handling
- **Agent 8**: `multiplayer.js` final verification (already mostly done)
- **Agent 9**: `test.js` QA additions (punch, crafting, inventory)
- **Agent 10**: `move-test.js` QA additions (movement during crafting)

## Workflow
1. Agents read this spec and relevant files
2. Agents work in parallel on independent files
3. Main agent integrates subagent outputs
4. Run tests: `node --check`, `test.js`, `move-test.js`, `mp-test.js`
5. Ensure 25/25 QA passes, then finalize