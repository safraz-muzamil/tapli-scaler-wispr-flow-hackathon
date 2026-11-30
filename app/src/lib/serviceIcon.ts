import { Car, ClipboardCheck, Droplets, Scissors, Sparkles, Truck, Wind, Wrench, Zap, type LucideIcon } from 'lucide-react'

/** Pick a picture for a service from its name. Vendors name services in their own words, so match loosely. */
const RULES: [RegExp, LucideIcon][] = [
  [/contract|amc|annual|maintenance|inspect|visit/i, ClipboardCheck],
  [/\bac\b|air|cool|gas|refill|compress/i, Wind],
  [/pcb|board|electr|wir|fan|motor|switch|bulb|light/i, Zap],
  [/plumb|pip|tap|leak|water|tank|drain/i, Droplets],
  [/clean|wash|polish/i, Sparkles],
  [/tailor|stitch|alter|cloth|blouse|suit/i, Scissors],
  [/mov|pack|shift|truck|load/i, Truck],
  [/cab|taxi|driv|car\b|ride|trip/i, Car],
]
export function serviceIcon(name: string): LucideIcon {
  return RULES.find(([re]) => re.test(name))?.[1] ?? Wrench
}
