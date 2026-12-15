import {memo} from 'react';
import {Ocean} from './Ocean';
import {Scenery} from './Scenery';
import {Life} from './Life';
export const World=memo(function World(){return <><Ocean/><Scenery/><Life/></>;});
