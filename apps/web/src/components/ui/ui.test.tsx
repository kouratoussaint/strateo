import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Alert, AuditProgress, Button, ErrorState, ScoreGauge, TextField, stageStates } from './index';

describe('Button', () => {
  it('annonce le chargement et bloque le double envoi', () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Analyser
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Analyser' });
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('est de type button par défaut (pas de soumission involontaire)', () => {
    render(<Button>Annuler</Button>);
    expect(screen.getByRole('button')).toHaveAttribute('type', 'button');
  });

  it('peut habiller un lien', () => {
    render(
      <Button asChild variant="secondary">
        <a href="#/aide">Aide</a>
      </Button>,
    );
    expect(screen.getByRole('link', { name: 'Aide' })).toHaveClass('rounded-button');
  });
});

describe('TextField', () => {
  it('associe libellé, aide et erreur', () => {
    render(<TextField label="Lien du profil" help="Adresse complète" error="Adresse invalide" />);
    const input = screen.getByLabelText('Lien du profil');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Adresse invalide Adresse complète');
  });
});

describe('Alert', () => {
  it('annonce immédiatement les erreurs et poliment le reste', () => {
    render(
      <>
        <Alert tone="danger" title="Fichier refusé" />
        <Alert tone="info" title="Information" />
      </>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Fichier refusé');
    expect(screen.getByRole('status')).toHaveTextContent('Information');
  });
});

describe('ScoreGauge', () => {
  it('affiche une décimale quand l’arrondi changerait le niveau', () => {
    render(<ScoreGauge score={79.6} coverage={95} status="published" reliability={0.83} />);
    expect(screen.getByText('79,6')).toBeInTheDocument();
    expect(screen.getByText('Bon')).toBeInTheDocument();
    expect(screen.getByText('95 % · Très complète')).toBeInTheDocument();
    expect(screen.getByText('83 %')).toBeInTheDocument();
    // Valeur finale présente dès le premier rendu (impression, onglet inactif, mouvement réduit).
    const ring = screen.getByTestId('score-ring');
    const circumference = Number(ring.getAttribute('stroke-dasharray'));
    expect(Number(ring.getAttribute('stroke-dashoffset'))).toBeCloseTo(circumference * (1 - 0.796), 6);
  });

  it('n’affiche jamais N/D comme un zéro', () => {
    render(<ScoreGauge score={null} coverage={39} status="insufficient_coverage" />);
    expect(screen.getByTestId('score-value')).toHaveTextContent('N/D');
    expect(screen.queryByText('0')).not.toBeInTheDocument();
    expect(screen.queryByTestId('score-ring')).not.toBeInTheDocument();
    expect(screen.getByText(/moins de 40 %/)).toBeInTheDocument();
    expect(screen.getByText('39 % · Insuffisante')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Stratéo Score' })).toBeInTheDocument();
  });

  it('signale un score partiel', () => {
    render(<ScoreGauge score={57.5} coverage={62} status="partial" />);
    expect(screen.getByText('Score partiel')).toBeInTheDocument();
    expect(screen.getByText('À améliorer')).toBeInTheDocument();
    expect(screen.getByText('58')).toBeInTheDocument();
  });
});

describe('AuditProgress', () => {
  it('reflète uniquement l’étape réelle', () => {
    expect(stageStates('analyzing')).toEqual(['done', 'done', 'current', 'pending', 'pending']);
    expect(stageStates('failed', 'scoring')).toEqual(['done', 'done', 'done', 'failed', 'pending']);
    expect(stageStates('completed')).toEqual(['done', 'done', 'done', 'done', 'done']);
    expect(stageStates('queued')).toEqual(['pending', 'pending', 'pending', 'pending', 'pending']);
  });

  it('marque l’étape courante pour les lecteurs d’écran', () => {
    render(<AuditProgress status="scoring" />);
    expect(screen.getByText('Calcul du score').closest('li')).toHaveAttribute('aria-current', 'step');
  });
});

describe('ErrorState', () => {
  it('propose une reprise sans détail technique', () => {
    const onRetry = vi.fn();
    render(<ErrorState onRetry={onRetry} />);
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(onRetry).toHaveBeenCalledOnce();
    expect(screen.getByRole('alert')).not.toHaveTextContent(/error|exception|stack/i);
  });
});
