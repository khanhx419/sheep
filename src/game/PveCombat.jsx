import { tr } from './i18n.js';
import { useEffect, useRef, useState } from 'react';
import * as T from 'three';
import { PveEngine } from './PveEngine.js';
import { createModelKit } from './worldModels.js';
import { createAtmosphere } from './worldAtmosphere.js';
import { dogAvailable } from './rules.js';
import { sound } from './audio.js';
import { gameKey, imeInterruptsGame, releaseGameKey, penWalls } from './worldMath.js';
import { animateWolf, fitCombatCamera, faceCombatActor } from './combatAnimation.js';
import { animateFarmSheep, animateFarmDog } from './farmAnimation.js';
import { createCombatCharms } from './combatCharms.js';
import { canUseCharm, CHARM_ITEMS } from './charms.js';
import './mystic.css';

export default function PveCombat({ state, dispatch }) {
  const host = useRef(null), engine = useRef(null), popLayer = useRef(null), latest = useRef(state); latest.current = state;
  const [view, setView] = useState({ label: 'Sói đang tìm sơ hở', stage: 'wait', stamina: 100, counter: false, attackReady: true, charmReady: true, poise: 0, combo: 0, enraged: false }), [error, setError] = useState(false);
  const pause = useRef(false); const [paused, setPaused] = useState(false);
  const [itemsOpen, setItemsOpen] = useState(false);
  const wolf = state.residents.find(s => s.id === state.activeId);
  useEffect(() => {
    dispatch({ type: 'PVE_BEGIN' });
    if (latest.current.combat.pendingBomb) dispatch({ type: 'RESOLVE_BOMB', id: latest.current.combat.pendingBomb });
    let renderer;
    try { renderer = new T.WebGLRenderer({ antialias: true }); } catch { setError(true); return; }
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap; renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.domElement.setAttribute('aria-label', 'Đấu trường PvE 3D trong chuồng'); host.current.appendChild(renderer.domElement);
    const scene = new T.Scene(), kit = createModelKit(); kit.environment(scene);
    const set = kit.supplements(scene); set.updatePen(latest.current.farm, true);
    scene.userData.shopCrates.visible = false;
    for (const key of ['divider', 'deity', 'merchant', 'shop', 'storage']) set[key].visible = false;
    set.gates.forEach(g => { g.rotation.y = g.userData.side * -1.45; });
    const atmosphere = createAtmosphere(scene); scene.fog = new T.FogExp2(0x273f49, .012);
    const camera = new T.OrthographicCamera(-9, 9, 6.8, -6.8, .1, 130); camera.position.set(8, 13, 15); camera.lookAt(0, .4, 0);
    scene.add(new T.HemisphereLight(0xb5cedb, 0x55654f, 1.5));
    const light = new T.DirectionalLight(0xc7dcff, 2.4); light.position.set(-5, 12, 7); light.castShadow = true; light.shadow.mapSize.set(1024, 1024); Object.assign(light.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10 }); light.shadow.bias = -.0004; scene.add(light);
    const warm = new T.DirectionalLight(0xffd09b, .9); warm.position.set(3, 4, 9); scene.add(warm);
    const player = kit.farmer(), enemy = kit.wolf(wolf.type), dog = kit.sheepdog(); scene.add(player, enemy, dog);
    const wolfMaterials = [];
    enemy.traverse(o => { if (o.isMesh && o.material?.emissive) { o.material = o.material.clone(); wolfMaterials.push(o.material); } });
    const aura = new T.PointLight(0xff4a2e, 0, 4.5, 1.4); aura.position.y = 1.3; enemy.add(aura);
    const starGeometry = new T.OctahedronGeometry(.09), starMaterial = new T.MeshBasicMaterial({ color: 0xffe27a });
    const stars = new T.Group(); for (let i = 0; i < 3; i++) stars.add(new T.Mesh(starGeometry, starMaterial)); scene.add(stars);
    const sheep = latest.current.flock.map((s, i) => ({ id: s.id, x: (i % 2 ? 1 : -1) * (4.5 - Math.floor(i / 2) % 3 * 1.02), z: -3.4 + Math.floor(i / 6) * 1.05 }));
    const flock = sheep.map((position, i) => { const mesh = kit.sheep(latest.current.flock[i], i); mesh.scale.multiplyScalar(.55); mesh.position.set(position.x, 0, position.z); scene.add(mesh); return mesh; });
    let wolfHitAt = -10, playerHitAt = -10, penHitAt = -10, previousHp = latest.current.combatHp;
    let hitstopUntil = 0, shake = 0, pendingHeavy = false, lastStage = 'wait', lastPerfect = -10;
    const cameraBase = new T.Vector3(8, 13, 15), projected = new T.Vector3();
    // Floating combat text, projected from the 3D arena onto the overlay.
    function pop(text, kind, at) {
      const layer = popLayer.current; if (!layer) return;
      projected.set(at.x, (at.y ?? 0) + 1.9, at.z).project(camera);
      const el = document.createElement('span'); el.className = `pve-pop ${kind}`; el.textContent = tr(text);
      el.style.left = `${(projected.x + 1) * 50 + (Math.random() - .5) * 6}%`; el.style.top = `${(1 - projected.y) * 50}%`;
      layer.appendChild(el); setTimeout(() => el.remove(), 950);
    }
    const controller = new PveEngine({ type: wolf.type, day: latest.current.day, difficulty: latest.current.difficulty, sheep,
      penBoundary: penWalls(latest.current.farm.expansion).slice(0, 5), dog: dogAvailable(latest.current),
      onHit: (amount, bleed) => { playerHitAt = controller.time; if (amount) { dispatch({ type: 'DAMAGE', amount, bleed }); sound('hit'); shake = Math.max(shake, .25); pop(`−${amount}`, 'player', controller.player); } else { sound('block'); } },
      onAttack: (counter, combo) => {
        const s = latest.current; if (s.combatHp <= 0 || s.player.weapon === 'gun' && !s.player.ammo) return;
        pendingHeavy = counter || combo === 3;
        dispatch({ type: 'STRIKE', position: s.player.weapon === 'gun' ? .75 : counter ? .5 : combo === 3 ? .53 : .65, roll: Math.random() }); sound('swing');
      },
      onSheepHit: id => dispatch({ type: 'SHEEP_HIT', id }),
      onPenHit: amount => {
        if (latest.current.farm.integrity <= 0) return;
        penHitAt = controller.time;
        dispatch({ type: 'PEN_HIT', amount });
        sound('woodBreak');
      },
      onDogHit: () => { if (dogAvailable(latest.current) && latest.current.combatHp > 0) dispatch({ type: 'PVE_DOG_HIT' }); },
      onCycle: () => dispatch({ type: 'END_DODGE' }),
      onBombHit: id => { dispatch({ type: 'RESOLVE_BOMB', id }); sound('explosion'); },
    }); engine.current = controller;
    const charmEffects = createCombatCharms(scene);
    function cast(item) {
      const s = latest.current;
      if (pause.current || s.phase !== 'combat' || s.combatHp <= 0 || !(s.inventory[item] > 0) || item === 'bombCharm' && s.combat.pendingBomb) return;
      const id = (s.combat.charmSequence || 0) + 1;
      if (controller.castCharm(item, id)) { dispatch({ type: 'CAST_CHARM', item, id }); sound(item === 'blinkCharm' ? 'teleport' : 'charmBurn'); }
    }
    controller.requestCharm = cast;
    if (controller.dog) dispatch({ type: 'DOG' });
    const ringGeometry = new T.RingGeometry(.82, 1, 48), lineGeometry = new T.PlaneGeometry(1, 1), bulletGeometry = new T.SphereGeometry(.24, 10, 8);
    const shockGeometry = new T.RingGeometry(.92, 1, 48), shockMat = new T.MeshBasicMaterial({ color: 0xffbc83, transparent: true, opacity: .7, side: T.DoubleSide, depthWrite: false });
    const warnMat = new T.MeshBasicMaterial({ color: 0xe5b76b, transparent: true, opacity: .65, side: T.DoubleSide, depthWrite: false });
    const hitMat = new T.MeshBasicMaterial({ color: 0xef6651, transparent: true, opacity: .8, side: T.DoubleSide, depthWrite: false });
    const shieldMat = new T.MeshBasicMaterial({ color: 0x97d6c1, transparent: true, opacity: .25, wireframe: true });
    const shield = new T.Mesh(new T.SphereGeometry(.7, 12, 8), shieldMat); scene.add(shield);
    const slashGeometry = new T.RingGeometry(.7, .76, 24, 1, -.7, 2), slashMaterial = new T.MeshBasicMaterial({ color: 0xffd69b, transparent: true, opacity: .8, side: T.DoubleSide, depthWrite: false });
    const slash = new T.Mesh(slashGeometry, slashMaterial), wolfSlash = new T.Group(); scene.add(slash, wolfSlash);
    const wolfSlashMaterial = slashMaterial.clone(); wolfSlashMaterial.color.set(0xf1a287);
    for (let i = 0; i < 3; i++) { const claw = new T.Mesh(slashGeometry, wolfSlashMaterial); claw.position.y = i * .15; wolfSlash.add(claw); }
    const sparkGeometry = new T.OctahedronGeometry(.055), sparkMaterial = new T.MeshBasicMaterial({ color: 0xffe8b0 });
    const sparks = new T.InstancedMesh(sparkGeometry, sparkMaterial, 12), sparkTransform = new T.Object3D(); sparks.frustumCulled = false; scene.add(sparks);
    const marks = Array.from({ length: 5 }, () => {
      const ring = new T.Mesh(ringGeometry, warnMat), line = new T.Mesh(lineGeometry, warnMat), bullet = new T.Mesh(bulletGeometry, hitMat), shock = new T.Mesh(shockGeometry, shockMat);
      ring.rotation.x = line.rotation.x = shock.rotation.x = -Math.PI / 2;
      scene.add(ring, line, bullet, shock);
      return { ring, line, bullet, shock };
    });
    const down = e => {
      if (e.ctrlKey || e.metaKey || e.altKey || imeInterruptsGame(e)) { controller.keys.clear(); return; }
      const code = gameKey(e);
      if (code === 'Escape' && !e.repeat) { pause.current = !pause.current; setPaused(pause.current); controller.keys.clear(); return; }
      if (pause.current || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      if (['KeyR', 'KeyQ'].includes(code)) { e.preventDefault(); if (!e.repeat) cast(code === 'KeyR' ? 'bombCharm' : 'blinkCharm'); return; }
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyJ', 'KeyK'].includes(code)) { e.preventDefault(); if (!e.repeat || !['Space', 'KeyJ'].includes(code)) controller.press(code); }
    };
    const up = e => releaseGameKey(controller.keys, e), blur = () => controller.keys.clear();
    document.addEventListener('keydown', down, true); document.addEventListener('keyup', up, true); window.addEventListener('blur', blur);
    document.addEventListener('compositionstart', blur); document.addEventListener('compositionend', blur); document.addEventListener('visibilitychange', blur);
    const resize = () => { const { width, height } = host.current.getBoundingClientRect(); if (!height) return; renderer.setSize(width, height, false); fitCombatCamera(camera, width, height); };
    const observer = new ResizeObserver(resize); observer.observe(host.current); resize();
    let frame, last = performance.now(), uiAt = 0, wonAt = 0;
    const draw = now => {
      frame = requestAnimationFrame(draw); const dt = Math.min(.05, (now - last) / 1000); last = now; if (document.hidden) { controller.keys.clear(); return; }
      const s = latest.current; controller.gun = s.player.weapon === 'gun'; controller.speedMultiplier = s.player.speedBuff || 1;
      set.updatePen(s.farm, true);
      if (s.combatHp > 0 && !pause.current && now >= hitstopUntil) controller.update(dt); else if (s.combatHp <= 0 && !wonAt) wonAt = now;
      if (wonAt && now - wonAt > 1000) { wonAt = Infinity; dispatch({ type: 'WON_FIGHT' }); }
      if (s.combatHp < previousHp) {
        const crit = s.combat.lastStrike?.label === 'Critical!', heavy = pendingHeavy || crit;
        wolfHitAt = controller.time; hitstopUntil = now + (heavy ? 130 : 55); shake = Math.max(shake, heavy ? .4 : .14);
        pop(`${previousHp - s.combatHp}`, heavy ? 'crit' : 'hit', controller.wolf); sound(heavy ? 'heavyHit' : 'hit'); pendingHeavy = false;
      }
      previousHp = s.combatHp;
      if (s.combatHp > 0 && !controller.enraged && s.combatHp / s.combat.wolfMaxHp < .5 && controller.enrage()) { sound('howl'); shake = Math.max(shake, .45); pop('Thần lực bộc phát!', 'rage', controller.wolf); }
      if (controller.stage === 'stagger' && lastStage !== 'stagger') { sound('stun'); shake = Math.max(shake, .3); pop('Choáng!', 'stun', controller.wolf); }
      if (controller.perfectAt !== lastPerfect) { lastPerfect = controller.perfectAt; if (lastPerfect > 0) { sound('parry'); pop('Đỡ hoàn hảo!', 'stun', controller.player); hitstopUntil = now + 90; } }
      lastStage = controller.stage;
      shake *= Math.exp(-dt * 9);
      camera.position.set(cameraBase.x + (Math.random() - .5) * shake, cameraBase.y + (Math.random() - .5) * shake * .6, cameraBase.z + (Math.random() - .5) * shake);
      const moving = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].some(key => controller.keys.has(key)), dodgeAge = controller.time - controller.dodgeAt;
      player.position.set(controller.player.x, dodgeAge < .38 ? Math.sin(dodgeAge / .38 * Math.PI) * .16 : moving ? Math.abs(Math.sin(controller.time * 10)) * .035 : .01, controller.player.z);
      faceCombatActor(player, controller.wolf, dodgeAge < .38 ? Math.sin(dodgeAge / .38 * Math.PI) * .25 : Math.max(0, 1 - (controller.time - playerHitAt) / .25) * Math.sin(controller.time * 35) * .1);
      player.userData.legs.forEach((leg, i) => { leg.rotation.x = moving ? Math.sin(controller.time * 11 + i * Math.PI) * .5 : 0; });
      player.userData.guardArm.rotation.x = controller.blocking ? -1.3 : moving ? Math.sin(controller.time * 11) * .15 : 0;
      const swingAge = controller.time - controller.attackAt;
      const heavySwing = controller.combo === 3;
      player.userData.arm.rotation.x = swingAge < .5 ? (heavySwing ? -2.4 : controller.combo === 2 ? -1.6 : -1.3) * Math.sin(Math.PI * Math.min(1, swingAge / .5)) : controller.blocking ? -.9 : 0;
      player.userData.arm.rotation.z = swingAge < .5 && controller.combo === 2 ? -.6 * Math.sin(Math.PI * swingAge / .5) : 0;
      const deathElapsed = s.combatHp <= 0 ? Number.isFinite(wonAt) ? Math.min(1.2, (now - wonAt) / 1000) : 1.2 : 0;
      const pose = animateWolf(enemy, deathElapsed ? { ...controller, time: controller.time + deathElapsed } : controller, { hitAt: wolfHitAt, deadAt: s.combatHp <= 0 ? controller.time : null });
      slash.visible = swingAge < .5; slash.position.copy(player.position).add(new T.Vector3(Math.sin(player.rotation.y) * .6, .9, Math.cos(player.rotation.y) * .6)); slash.rotation.set(-.4, player.rotation.y, (controller.combo === 2 ? 1.5 - swingAge * 7 : -1.5 + swingAge * 7)); slash.scale.setScalar(heavySwing ? 1.5 : 1); slashMaterial.color.set(heavySwing ? 0xffb15c : 0xffd69b); slashMaterial.opacity = Math.max(0, 1 - swingAge / .5) * .8;
      wolfSlash.visible = pose.strike && ['fan', 'slam', 'dash'].includes(controller.pattern); wolfSlash.position.copy(enemy.position).add(new T.Vector3(0, 1, 0)); wolfSlash.rotation.set(-.3, enemy.rotation.y, -.9 + pose.progress * 2.8);
      const hitAge = controller.time - wolfHitAt; sparks.visible = hitAge < .4;
      if (sparks.visible) { for (let i = 0; i < 12; i++) { const angle = i * 2.399; sparkTransform.position.set(enemy.position.x + Math.sin(angle) * hitAge * 2.8, 1 + hitAge * 2 - hitAge * hitAge * 5 + i % 3 * .1, enemy.position.z + Math.cos(angle) * hitAge * 2.8); sparkTransform.scale.setScalar(1 - hitAge / .4); sparkTransform.updateMatrix(); sparks.setMatrixAt(i, sparkTransform.matrix); } sparks.instanceMatrix.needsUpdate = true; }
      const flash = Math.max(0, 1 - hitAge / .14), rage = controller.enraged && s.combatHp > 0 ? .25 + Math.sin(controller.time * 6) * .1 : 0;
      for (const m of wolfMaterials) { m.emissive.setRGB(flash + rage, flash + rage * .15, flash + rage * .05); m.emissiveIntensity = 1; }
      aura.intensity = rage ? 4 + Math.sin(controller.time * 9) * 1.5 : 0;
      stars.visible = controller.stage === 'stagger';
      if (stars.visible) stars.children.forEach((star, i) => { const a = controller.time * 4 + i * 2.094; star.position.set(enemy.position.x + Math.cos(a) * .45, enemy.position.y + 2.25 * enemy.scale.y, enemy.position.z + Math.sin(a) * .45); star.rotation.y = a * 2; });
      const dogStrike = controller.time - controller.dogAt < .7;
      const target = controller.dog && dogStrike ? { x: enemy.position.x + .5, z: enemy.position.z } : { x: player.position.x + 1, z: player.position.z - .8 };
      dog.visible = controller.dog; dog.position.lerp(new T.Vector3(target.x, .02 + (dogStrike ? Math.abs(Math.sin(now * .008)) * .035 : 0), target.z), 1 - Math.exp(-dt * 4)); dog.lookAt(enemy.position.x, dog.position.y, enemy.position.z);
      animateFarmDog(dog, controller.time, { night: true, alert: dogStrike, playerPosition: enemy.position });
      dog.userData.tail.rotation.z = Math.sin(controller.time * (dogStrike ? 12 : 3)) * .2;
      dog.userData.head.rotation.x = dogStrike ? Math.sin(controller.time * 12) * .14 : .02;
      dog.userData.legs.forEach((leg, i) => { leg.rotation.x = dogStrike ? Math.sin(controller.time * 14 + i * Math.PI) * .5 : 0; });
      shield.visible = controller.blocking || !!s.player.wardCharges; shieldMat.color.set(s.player.wardCharges ? 0xc0b7eb : 0x97d6c1); shield.position.copy(player.position); shield.position.y += .7;
      charmEffects.update(controller);
      flock.forEach((mesh, i) => { const animal = s.flock.find(a => a.id === sheep[i].id); mesh.visible = !!animal;
        animateFarmSheep(mesh, controller.time, { night: true });
        mesh.userData.head.rotation.x += Math.sin(controller.time * 8 + i) * .04; mesh.position.y = pose.strike ? Math.abs(Math.sin(controller.time * 18 + i)) * .035 : 0; mesh.userData.ears.forEach((ear, side) => { ear.rotation.z = (side ? 1 : -1) * (pose.strike ? .6 : .28); });
        mesh.userData.hungerBar.visible = !!animal && s.difficulty !== 'easy' && animal.hp < 100; mesh.userData.hungerBar.quaternion.copy(mesh.quaternion.clone().invert().multiply(camera.quaternion));
        const hp = (animal?.hp ?? 100) / 100; mesh.userData.hungerFill.scale.x = hp; mesh.userData.hungerFill.position.x = (hp - 1) / 2;
      });
      const impact = controller.stage === 'strike' ? 1 - controller.timer / controller.stageDuration : 0;
      shockMat.opacity = Math.max(0, 1 - impact) * .8;
      warm.intensity = .9 + Math.max(0, 1 - (controller.time - penHitAt) / .35) * 1.2;
      marks.forEach((mark, i) => { const effect = controller.effects[i]; for (const object of Object.values(mark)) object.visible = false; if (!effect) return;
        const telegraphLine = effect.line || effect.projectile && controller.stage === 'windup';
        const object = telegraphLine ? mark.line : effect.projectile && controller.stage === 'strike' ? mark.bullet : mark.ring; object.visible = true; object.material = controller.stage === 'strike' ? hitMat : warnMat;
        if (telegraphLine) { const length = effect.line ? effect.length : controller.projectileSpeed * 1.4; object.position.set(effect.x + effect.dx * length / 2, .06, effect.z + effect.dz * length / 2); object.rotation.set(-Math.PI / 2, 0, -Math.atan2(effect.dx, effect.dz)); object.scale.set(effect.line ? effect.width * 2 : effect.radius * 2, length, 1); }
        else { object.position.set(effect.x, effect.projectile && controller.stage === 'strike' ? .6 : .07, effect.z); object.scale.setScalar(object === mark.bullet ? effect.radius / .24 : effect.radius || .5); }
        if (object === mark.ring && impact > 0) {
          mark.shock.visible = true;
          mark.shock.position.set(effect.x, .085, effect.z);
          mark.shock.scale.setScalar(effect.radius * (.25 + .9 * impact));
        }
      });
      atmosphere.update(controller.time, true, s.farm.weather === 'rainy');
      scene.userData.countryside.update(controller.time, true, s.farm.weather === 'rainy');
      scene.userData.ambience.update(controller.time, { night: true, rainy: s.farm.weather === 'rainy' });
      scene.userData.planting.update(controller.time);
      renderer.render(scene, camera);
      if (now - uiAt > 90) { uiAt = now; setView({ label: s.combatHp <= 0 ? 'Sói đã gục' : controller.label, stage: controller.stage, stamina: Math.round(controller.stamina), counter: controller.time < controller.counterUntil, attackReady: controller.time >= controller.attackReadyAt, charmReady: controller.time >= controller.charmReadyAt, poise: Math.round(controller.staggered ? 100 : controller.poise), combo: controller.time - controller.attackAt < 1.3 ? controller.combo : 0, enraged: controller.enraged }); }
    }; frame = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); document.removeEventListener('keydown', down, true); document.removeEventListener('keyup', up, true); document.removeEventListener('compositionstart', blur); document.removeEventListener('compositionend', blur); document.removeEventListener('visibilitychange', blur); window.removeEventListener('blur', blur); charmEffects.dispose(); atmosphere.dispose(); kit.dispose(); for (const g of [ringGeometry, shockGeometry, lineGeometry, bulletGeometry, shield.geometry]) g.dispose(); slashGeometry.dispose(); slashMaterial.dispose(); starGeometry.dispose(); starMaterial.dispose(); wolfMaterials.forEach(m => m.dispose()); wolfSlashMaterial.dispose(); sparkGeometry.dispose(); sparkMaterial.dispose(); warnMat.dispose(); hitMat.dispose(); shockMat.dispose(); shieldMat.dispose(); light.shadow.map?.dispose(); renderer.dispose(); renderer.domElement.remove(); engine.current = null; };
  }, [state.activeId, state.difficulty, dispatch]);
  function press(code) { if (!pause.current) engine.current?.press(code); }
  return <div className="pve-combat"><div className="pve-scene" ref={host} />{tr(error && <div className="pve-error">Không thể dựng cảnh chiến đấu WebGL. Hãy bật tăng tốc đồ họa và tải lại game.</div>)}
    {tr(paused && <div className="pve-pause"><h2>Tạm dừng</h2><button className="button primary" onClick={() => { pause.current = false; setPaused(false); }}>Tiếp tục trận đấu</button></div>)}
    <div className="pve-pops" ref={popLayer} aria-hidden="true" />
    <div className={`pve-enemy ${view.enraged ? 'enraged' : ''}`}><strong>{tr(wolf.speciesName || wolf.name)}{view.enraged && tr(' · Thần lực')}</strong><div><i style={{ width: `${state.combatHp / state.combat.wolfMaxHp * 100}%` }} /></div><span>{tr(state.combatHp)}{tr("/")}{tr(state.combat.wolfMaxHp)}{tr(" HP")}</span><div className="pve-poise" title={tr('Thanh choáng: đòn nặng và đỡ hoàn hảo làm đầy')}><i style={{ width: `${view.poise}%` }} /></div></div>
    {view.combo > 0 && <div className={`pve-combo c${view.combo}`}>{tr(`Đòn ${view.combo}/3`)}</div>}
    <div className="pve-pen-status" data-damaged={state.farm.integrity < 40}>
      <span>{tr(state.farm.integrity ? `Độ bền chuồng · ${state.farm.integrity}/100` : 'Chuồng bị phá')}</span>
      {state.farm.choresMissed && <small>{tr('Sát thương vũ khí −20% đêm nay')}</small>}
    </div>
    <div className={`pve-skill ${view.stage}`}>{tr(view.stage === 'windup' ? `⚠ ${view.label}` : view.stage === 'roar' ? '⚠ Thần lực bộc phát · sói nhanh hơn' : view.stage === 'stagger' ? 'Sói choáng · Đánh mạnh vào!' : view.counter ? 'Sơ hở · Phản đòn!' : view.stage === 'strike' ? view.label : '')}</div>
    <div className="pve-controls"><div className="pve-stamina"><span>{tr("Thể lực")}</span><div><i style={{ width: `${view.stamina}%` }} /></div></div><div className="pve-buttons"><button disabled={paused || !view.attackReady || state.combatHp <= 0} onClick={() => press('KeyJ')}>{tr(view.attackReady ? 'Tấn công · J' : 'Hồi đòn…')}</button><button onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); press('KeyK'); }} onPointerUp={() => engine.current?.release('KeyK')} onLostPointerCapture={() => engine.current?.release('KeyK')}>{tr("Đỡ · K")}</button><button onClick={() => press('Space')}>{tr("Né · Space")}</button><button onClick={() => dispatch({ type: 'SWITCH_WEAPON' })}>{tr(state.player.weapon === 'gun' ? `Súng · ${state.player.ammo}` : 'Cận chiến')}</button><button onClick={() => setItemsOpen(v => !v)}>{tr("Vật phẩm")}</button></div>{tr(itemsOpen && <div className="pve-buttons pve-items">{[['medicine', 'Hồi máu'], ['repairKit', 'Sửa giáp'], ['strengthPotion', 'Tăng lực'], ['wardCharm', 'Da Đá'], ['speedCharm', 'Phong Hành'], ['moonCharm', 'Trăng Bạc']].map(([id, name]) => <button key={id} disabled={!state.inventory[id] || paused || CHARM_ITEMS[id] && !canUseCharm(state, id)} onClick={() => dispatch({ type: 'USE', item: id })}>{name} ×{state.inventory[id]}</button>)}</div>)}<div className="pve-charms">{tr([['bombCharm', 'Bùa nổ · R'], ['blinkCharm', 'Dịch chuyển · Q']].filter(([id]) => state.inventory[id] > 0).map(([id, name]) => <button key={id} disabled={paused || !view.charmReady || state.combatHp <= 0 || id === 'bombCharm' && !!state.combat.pendingBomb} onClick={() => engine.current?.requestCharm(id)}>{name} ×{state.inventory[id]}</button>))}</div>{tr((state.player.speedBuff > 1 || state.player.charmDamageBuff > 1 || state.player.wardCharges > 0) && <small className="pve-magic-status">{[state.player.speedBuff > 1 && 'Tốc độ +35%', state.player.charmDamageBuff > 1 && 'Sát thương +30%', state.player.wardCharges > 0 && 'Da Đá: 1 đòn'].filter(Boolean).join(' · ')}</small>)}<small>{tr(dogAvailable(state) ? 'Mực đang hỗ trợ' : 'Mực nghỉ sau khi kiểm tra')}{tr(" · ")}{tr(state.difficulty === 'easy' ? 'Cừu được bảo vệ' : `Đàn còn ${state.flock.length} con`)}</small></div>
    <div className="pve-move">{tr([['↑', 'KeyW'], ['←', 'KeyA'], ['↓', 'KeyS'], ['→', 'KeyD']].map(([label, key]) => <button key={key} onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); press(key); }} onPointerUp={() => engine.current?.release(key)} onLostPointerCapture={() => engine.current?.release(key)}>{label}</button>))}</div>
  </div>;
}
