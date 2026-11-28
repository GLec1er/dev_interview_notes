import React, { useState } from 'react';
import { Fab, Tooltip } from '@mui/material';
import { Help as HelpIcon } from '@mui/icons-material';
import { FeedbackDialog } from './FeedbackDialog';

export const FeedbackFab: React.FC = () => {
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <>
      <Tooltip title="Отправить замечание или предложение" arrow placement="left">
        <Fab
          color="primary"
          aria-label="feedback"
          onClick={() => setDialogOpen(true)}
          sx={{
            position: 'fixed',
            bottom: 32,
            right: 32,
          }}
        >
          <HelpIcon sx={{ fontSize: '1.5rem' }} />
        </Fab>
      </Tooltip>

      <FeedbackDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
      />
    </>
  );
};
