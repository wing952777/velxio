import { BoardFallbackIcon } from '../ui/CustomIcons';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import type { BoardKind } from '../../types/board';
import { BOARD_KIND_LABELS } from '../../types/board';
import { getProBoard } from '../../lib/proBoardRegistry';
import { YY_BOARD_KINDS } from '../../yystudio/catalog';

const PRO_FALLBACK_ICON = <BoardFallbackIcon />;

interface BoardPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectBoard: (kind: BoardKind) => void;
}

export const BoardPickerModal = ({ isOpen, onClose, onSelectBoard }: BoardPickerModalProps) => {
  const { t } = useTranslation();
  if (!isOpen) return null;

  const boards = YY_BOARD_KINDS as unknown as BoardKind[];

  return createPortal(
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.6)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9000,
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: 'var(--wb-2)',
          border: '1px solid var(--wb-7)',
          borderRadius: 8,
          padding: 24,
          minWidth: 400,
          maxWidth: 500,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 style={{ color: 'var(--wb-12)', margin: '0 0 16px 0', fontSize: 16 }}>
          {t('editor.boardPicker.title', 'Select YYStudio Board')}
        </h3>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {boards.map((kind) => {
            const def = getProBoard(kind);
            return (
              <button
                key={kind}
                onClick={() => {
                  onSelectBoard(kind);
                  onClose();
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '12px 14px',
                  background: 'var(--wb-5)',
                  border: '1px solid var(--wb-8)',
                  borderRadius: 6,
                  cursor: 'pointer',
                  color: 'var(--wb-12)',
                  textAlign: 'left',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--wb-7)')}
                onMouseLeave={(e) => (e.currentTarget.style.background = 'var(--wb-5)')}
              >
                <span
                  style={{
                    fontSize: 20,
                    width: 28,
                    textAlign: 'center',
                    color: def?.color ?? '#38bdf8',
                  }}
                >
                  {def?.icon ?? PRO_FALLBACK_ICON}
                </span>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>
                    {BOARD_KIND_LABELS[kind] ?? def?.label ?? kind}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--wb-10)', marginTop: 2 }}>
                    {def?.description ?? ''}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <button
          onClick={onClose}
          style={{
            marginTop: 16,
            padding: '6px 14px',
            background: 'transparent',
            border: '1px solid var(--wb-8)',
            borderRadius: 4,
            color: 'var(--wb-10)',
            cursor: 'pointer',
            fontSize: 12,
          }}
        >
          Cancel
        </button>
      </div>
    </div>,
    document.body,
  );
};
