import { Box, Stack, Tooltip, Typography } from '@mui/material';
import {
  CodeRounded as TechIcon,
  GroupsRounded as FinalIcon,
  PhoneInTalkRounded as ScreenIcon,
  SendRounded as ApplyIcon,
  WorkspacePremiumRounded as OfferIcon,
} from '@mui/icons-material';
import { useTokens } from '../../theme/tokens';
import { plural } from '../../utils/difficulty';
import { FUNNEL, funnelCaption, funnelPosition, stageThreshold } from './companies';
import type { FunnelStage } from './companies';

const ICONS: Record<FunnelStage['key'], typeof ApplyIcon> = {
  apply: ApplyIcon,
  screen: ScreenIcon,
  tech: TechIcon,
  final: FinalIcon,
  offer: OfferIcon,
};

const q = (n: number) => `${n} ${plural(n, ['вопрос', 'вопроса', 'вопросов'])}`;

interface CompanyFunnelProps {
  done: number;
  total: number;
  /** mini — пять сегментов для карточки компании. */
  variant?: 'full' | 'mini';
}

/** Воронка найма: отклик → скрининг → техсекция → финал → оффер. */
export const CompanyFunnel = ({ done, total, variant = 'full' }: CompanyFunnelProps) => {
  const { c } = useTokens();
  const { reached } = funnelPosition(done, total);
  const offerColor = '#E8B84A';

  if (variant === 'mini') {
    return (
      <Stack direction="row" spacing={0.5} aria-hidden>
        {FUNNEL.map((stage, i) => (
          <Box
            key={stage.key}
            sx={{
              flex: 1,
              height: 4,
              borderRadius: 99,
              backgroundColor: i <= reached ? (stage.key === 'offer' ? offerColor : c.accent) : c.track,
            }}
          />
        ))}
      </Stack>
    );
  }

  return (
    <Box>
      <Box component="ol" aria-label="Воронка найма" sx={{ listStyle: 'none', m: 0, p: 0, display: 'flex', alignItems: 'flex-start' }}>
        {FUNNEL.map((stage, i) => {
          const Icon = ICONS[stage.key];
          const done_ = i <= reached;
          const current = i === reached + 1;
          const isOffer = stage.key === 'offer';
          const color = done_ ? (isOffer ? offerColor : c.accent) : current ? c.text : c.textSubtle;
          const need = total > 0 ? stageThreshold(total, i) : 0;
          return (
            <Box
              component="li"
              key={stage.key}
              aria-current={current ? 'step' : undefined}
              sx={{ flex: 1, position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 0 }}
            >
              {i > 0 && (
                <Box
                  aria-hidden
                  sx={{
                    position: 'absolute',
                    top: 15,
                    right: '50%',
                    width: '100%',
                    height: 2,
                    backgroundColor: done_ ? c.accent : c.track,
                    zIndex: 0,
                  }}
                />
              )}
              <Tooltip title={`${stage.label}: ${q(need)} из ${total}`}>
                <Box
                  sx={{
                    position: 'relative',
                    zIndex: 1,
                    width: 32,
                    height: 32,
                    borderRadius: '50%',
                    display: 'grid',
                    placeItems: 'center',
                    color: done_ ? c.bg : color,
                    backgroundColor: done_ ? (isOffer ? offerColor : c.accent) : c.surface,
                    border: `2px solid ${done_ ? 'transparent' : current ? c.text : c.borderStrong}`,
                    boxShadow: done_ && isOffer ? `0 0 16px ${offerColor}` : 'none',
                  }}
                >
                  <Icon sx={{ fontSize: 17 }} />
                </Box>
              </Tooltip>
              <Typography
                variant="caption"
                sx={{ mt: 0.75, fontSize: '0.6875rem', fontWeight: current || done_ ? 700 : 500, color, textAlign: 'center', lineHeight: 1.2 }}
              >
                {stage.label}
              </Typography>
            </Box>
          );
        })}
      </Box>
      <Typography variant="body2" sx={{ mt: 1.5, color: c.textMuted, textAlign: 'center' }}>
        {funnelCaption(done, total)}
      </Typography>
    </Box>
  );
};
