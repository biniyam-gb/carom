import type { Idea } from './kit.ts'
import { catchUp, leapfrog, pedal, seesaw, together } from './loose.ts'
import { sides } from './sides.ts'
import { hammer, stride, swing } from './tied.ts'

export const IDEAS: Idea[] = [sides, catchUp, together, hammer, swing, stride, leapfrog, seesaw, pedal]
