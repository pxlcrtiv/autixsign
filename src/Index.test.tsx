import { describe, it, expect } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import Index from './pages/Index';

describe('Index Page', () => {
  it('should render the landing page components', () => {
    render(
      <BrowserRouter>
        <Index />
      </BrowserRouter>
    );

    // Since the Index page renders several components without specific text,
    // we'll check if the main container is rendered
    expect(document.querySelector('div.min-h-screen')).toBeInTheDocument();
  });
});