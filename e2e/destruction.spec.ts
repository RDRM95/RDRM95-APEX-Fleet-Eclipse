import { expect, test } from '@playwright/test';

/**
 * Owner's request, 3 Dec 2026: "maximum effort ship design and destruction effects, none of the lego frame fall
 * apart ... satisfying impacts, damage levels and destruction ... unique and varied destruction animation
 * relevant to each ship type".
 *
 * In the real game, with the real renderer: a hull that is hurt is drawn with wounds (its damage shader compiles
 * and links); a destroyed hull is torn into sections of itself, which drift as wrecks and are gone in the end;
 * nothing is flung apart mesh by mesh; and no shader fails.
 */
declare global { interface Window { reaperwar: any } } // eslint-disable-line @typescript-eslint/no-explicit-any

test('a hurt hull shows its wounds; a destroyed hull is torn into sections that drift and crumble', async ({ page }) => {
  test.slow();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  await page.click('[data-menu="quick-battle"]');
  await page.click('[data-action="launch"]');
  await expect(page.locator('[data-action="pause"]')).toBeVisible();
  await page.click('[data-action="pause"]');
  // Every frame from here is one the test asks for.
  const hull = await page.evaluate(() => {
    const b = window.reaperwar.battle;
    cancelAnimationFrame(b.raf); b.loop = () => {};
    const s = b.sim.ships.find((x: any) => x.alive && x.role === 'cruiser' && x.faction !== 'reaper') // eslint-disable-line @typescript-eslint/no-explicit-any
      ?? b.sim.ships.find((x: any) => x.alive && (x.role === 'frigate' || x.role === 'dreadnought') && x.faction !== 'reaper'); // eslint-disable-line @typescript-eslint/no-explicit-any
    b.view.followId = s.id; b.view.selectedIds.clear(); b.view.selectedIds.add(s.id); b.setCamera('tactical');
    b.view.update(0.016, 1);
    const L = b.view.visuals.get(s.id).built.lengthUnits, rig = b.view.rig;
    rig.focus.set(s.pos.x * 10, s.pos.y * 10, s.pos.z * 10); rig.distance = L * 3;
    for (let i = 0; i < 30; i++) b.view.update(0.2, 1);
    b.view.render();
    return { id: s.id as string, role: s.role as string, meshes: b.view.visuals.get(s.id).built.group.children.filter((c: any) => c.isMesh).length as number }; // eslint-disable-line @typescript-eslint/no-explicit-any
  });
  expect(hull.meshes).toBeGreaterThanOrEqual(3);

  // 1. Hurt: below 35 % it carries five wounds and is scorched, and what it is drawn with has compiled.
  const hurt = await page.evaluate((id) => {
    const b = window.reaperwar.battle, s = b.sim.getShip(id), v = b.view.visuals.get(id);
    const before = { damage: !!v.damage };
    s.hull = s.maxHull * 0.3;
    for (let i = 0; i < 60; i++) b.view.update(1 / 30, 1);
    b.view.render();
    const u = v.damage.uniforms;
    return { before, wounds: u.uWounds.value.filter((w: any) => w.w > 0).length as number, char: u.uChar.value as number, inner: u.uInner.value as number, // eslint-disable-line @typescript-eslint/no-explicit-any
      materials: v.damage.materials.length as number, doubleSided: v.damage.materials.every((m: any) => m.side === 2) as boolean }; // eslint-disable-line @typescript-eslint/no-explicit-any
  }, hull.id);
  // An unmarked hull shares the fleet's materials; it is given its own when it is first hurt.
  expect(hurt.before.damage).toBe(false);
  expect(hurt.wounds).toBe(5);
  expect(hurt.char).toBeGreaterThan(0.3);
  expect(hurt.inner).toBeGreaterThan(0);
  expect(hurt.materials).toBeGreaterThanOrEqual(3);
  expect(hurt.doubleSided).toBe(true);

  // 2. Destroyed by a beam: cut in two along it. The sections are the ship's model, not its meshes flung apart.
  const torn = await page.evaluate((id) => {
    const b = window.reaperwar.battle, s = b.sim.getShip(id), v = b.view.visuals.get(id);
    v.blow = { cause: 'beam', at: [0.05, 0.02, 0.05], dir: [-0.9, -0.3, 0.1], t: b.sim.time };
    s.vel.x = s.vel.y = s.vel.z = 0;
    s.hull = 0; s.alive = false;
    for (let i = 0; i < 90; i++) b.view.update(1 / 30, 1);
    b.view.render();
    const wrecks = b.view.effects.wrecks;
    const sections = wrecks.group.children.map((root: any) => ({ // eslint-disable-line @typescript-eslint/no-explicit-any
      meshes: root.children[0].children.filter((c: any) => c.isMesh).length as number, // eslint-disable-line @typescript-eslint/no-explicit-any
      at: [root.position.x, root.position.y, root.position.z] as number[] }));
    return { style: v.dying.plan.style as string, removed: v.removed as boolean, count: wrecks.count as number, sections, inScene: !!b.view.scene.getObjectByName(id), stats: { ...wrecks.stats } };
  }, hull.id);
  expect(torn.style).toBe('sliced');
  expect(torn.removed).toBe(true);
  expect(torn.count).toBeGreaterThanOrEqual(2);
  // Each section is the whole model (drawn with its side of the cut): as many meshes as the ship had.
  for (const section of torn.sections) expect(section.meshes).toBe(hull.meshes);
  const [a, b] = torn.sections;
  expect(Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1], a.at[2] - b.at[2])).toBeGreaterThan(0.05);

  // 3. In the end the wreck is gone, and everything it was drawn with has been let go.
  const gone = await page.evaluate(() => {
    const b = window.reaperwar.battle;
    for (let i = 0; i < 30 * 30 && b.view.effects.wrecks.count; i++) b.view.update(1 / 30, 1);
    b.view.render();
    return { count: b.view.effects.wrecks.count as number, left: b.view.effects.wrecks.group.children.length as number };
  });
  expect(gone.count).toBe(0);
  expect(gone.left).toBe(0);
  expect(errors).toEqual([]);
});
