// Fork only (band setups PR 6): HarambeFit's equipment catalogue as one preset for Settings,
// Equipment, Bars, platforms and ropes. HarambeFit's own ids are kept, so sets imported or
// backfilled from HarambeFit and sets logged here share setups. Read from harambe.fit's entry
// bundle (index-DjWSjQwE.js) on 2026-12-30: weights in pounds converted to kg at 0.001, lengths
// kept in inches (a bar's length, a hook drop, a platform's span and thickness, a rope's flat
// length). The Handle's length is "platform" there and the Door Anchor's span and thickness are
// 0, so those are left out.
import type { BandGear } from './band-gear.ts'

export const CYBERPLATE_X3: BandGear = {
  bars: [
    { id: 'cyberbar', name: 'CyberBar', kg: 4.99, len: 35.25, attach: 'slings' },
    { id: 'armbar', name: 'Arm Bar', kg: 4.99, len: 35.25, attach: 'slings' },
    { id: 'handle', name: 'Handle', kg: 0.454, attach: 'slings' },
    { id: 'tbar_v1', name: 'T-Bar V1', kg: 1.588, len: 28, attach: 'slings' },
    { id: 'tbar_v2', name: 'T-Bar V2 / CyberBar Travel', kg: 2.495, len: 27.75, attach: 'slings' },
    { id: 'kbar_v1', name: 'K-Bar V1', kg: 4.627, len: 35.75, attach: 'slings' },
    { id: 'ogbar', name: 'OG Bar', kg: 4.99, len: 36.75, attach: 'slings' },
    { id: 'x3_bar', name: 'X3 Bar', kg: 1.814, len: 21.5, attach: 'hooks', drop: 2.5 },
    { id: 'x3_long_bar', name: 'X3 Long Bar', kg: 2.722, len: 29.5, attach: 'hooks', drop: 2.5 },
  ],
  platforms: [
    { id: 'cyberplate_main', name: 'CyberPlate (Main)', span: 22, thick: 0.9 },
    { id: 'cyberplate_side', name: 'CyberPlate (Side)', span: 11.8, thick: 1.15 },
    { id: 'door_anchor', name: 'Door Anchor' },
    { id: 'the_plate_main', name: 'The Plate (Main)', span: 21.5, thick: 1 },
    { id: 'the_plate_side', name: 'The Plate (Side)', span: 11.5, thick: 0.75 },
    { id: 'travel_plate_main', name: 'Travel Plate (Main)', span: 17, thick: 1 },
    { id: 'travel_plate_side', name: 'Travel Plate (Side)', span: 10.8, thick: 1 },
    { id: 'x3_ground_plate', name: 'X3 Ground Plate', span: 19, thick: 0.1875 },
  ],
  ropes: [
    { id: 'black', name: 'Black', len: 5 },
    { id: 'yellow', name: 'Yellow', len: 6 },
    { id: 'white', name: 'White', len: 12.5 },
    { id: 'blue', name: 'Blue', len: 29 },
  ],
  dflt: { bar: 'cyberbar', plat: 'cyberplate_main', rope: 'black' },
}

/** The gear sheet's preset buttons; `label` is a locale key. */
export const GEAR_PRESETS = [{ id: 'cyberplate-x3', label: 'Add the CyberPlate and X3 gear', gear: CYBERPLATE_X3 }] as const
