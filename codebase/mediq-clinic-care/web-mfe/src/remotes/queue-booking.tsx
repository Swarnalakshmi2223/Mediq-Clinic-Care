import { createRoot } from 'react-dom/client';
import type { MfeModule } from '../contract';
import { PortalRemote } from '../PortalRemote';

const module: MfeModule = {
  mount(container, context) {
    const root = createRoot(container);
    root.render(<PortalRemote context={context} />);
    return { unmount: () => root.unmount() };
  },
};

export const mount = module.mount;
