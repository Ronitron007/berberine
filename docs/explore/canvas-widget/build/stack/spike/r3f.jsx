import { Canvas } from '@react-three/fiber';
import { createRoot } from 'react-dom/client';
createRoot(document.body).render(<Canvas gl={{preserveDrawingBuffer:true}}><mesh><boxGeometry/><meshStandardMaterial/></mesh></Canvas>);
