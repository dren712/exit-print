use anchor_lang::prelude::*;
use anchor_lang::solana_program::hash::hashv;
use anchor_spl::token_interface::Mint;

declare_id!("2LvoWTvAHe6ZQTomM7BNkxW7at8Q8vGtZDPGCxEZCCAm");

const MAX_ROWS: u32 = 1 << 16;

#[program]
pub mod survey_registry {
    use super::*;

    pub fn publish_snapshot(
        ctx: Context<PublishSnapshot>,
        version: u32,
        merkle_root: [u8; 32],
        row_count: u32,
        snapshot_ts: i64,
        methodology_hash: [u8; 32],
    ) -> Result<()> {
        require!(version > 0, RegistryError::InvalidVersion);
        require!(
            (1..=MAX_ROWS).contains(&row_count),
            RegistryError::InvalidRowCount
        );
        require!(snapshot_ts > 0, RegistryError::InvalidTimestamp);
        require!(
            merkle_root != [0; 32] && methodology_hash != [0; 32],
            RegistryError::EmptyHash
        );
        let publisher = ctx.accounts.publisher.key();
        ctx.accounts.snapshot.set_inner(Snapshot {
            publisher,
            version,
            merkle_root,
            row_count,
            snapshot_ts,
            methodology_hash,
            bump: ctx.bumps.snapshot,
        });
        emit!(SnapshotPublished {
            snapshot: ctx.accounts.snapshot.key(),
            publisher,
            version,
            row_count,
            merkle_root
        });
        Ok(())
    }

    pub fn verify_row(
        ctx: Context<VerifyRow>,
        index: u32,
        row_hash: [u8; 32],
        proof: Vec<[u8; 32]>,
    ) -> Result<()> {
        let snapshot = &ctx.accounts.snapshot;
        let mint = ctx.accounts.mint.key();
        require!(index < snapshot.row_count, RegistryError::InvalidIndex);
        let depth = u32::BITS - (snapshot.row_count - 1).leading_zeros();
        require_eq!(proof.len(), depth as usize, RegistryError::InvalidProof);

        let mut node = hashv(&[&[0], mint.as_ref(), &row_hash]).to_bytes();
        let (mut position, mut width) = (index, snapshot.row_count);
        for sibling in &proof {
            if (position ^ 1) >= width {
                require!(*sibling == node, RegistryError::InvalidProof);
            }
            let (left, right) = if position & 1 == 0 {
                (&node, sibling)
            } else {
                (sibling, &node)
            };
            node = hashv(&[&[1], left, right]).to_bytes();
            position /= 2;
            width = width.div_ceil(2);
        }
        require!(node == snapshot.merkle_root, RegistryError::InvalidProof);
        emit!(RowVerified {
            snapshot: snapshot.key(),
            mint,
            index,
            row_hash
        });
        Ok(())
    }
}

#[derive(Accounts)]
#[instruction(version: u32)]
pub struct PublishSnapshot<'info> {
    #[account(mut)]
    pub publisher: Signer<'info>,
    #[account(
        init, payer = publisher, space = 8 + Snapshot::INIT_SPACE,
        seeds = [b"snapshot", publisher.key().as_ref(), &version.to_le_bytes()], bump
    )]
    pub snapshot: Account<'info, Snapshot>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct VerifyRow<'info> {
    #[account(
        seeds = [b"snapshot", snapshot.publisher.as_ref(), &snapshot.version.to_le_bytes()],
        bump = snapshot.bump
    )]
    pub snapshot: Account<'info, Snapshot>,
    pub mint: InterfaceAccount<'info, Mint>,
}

#[account]
#[derive(InitSpace)]
pub struct Snapshot {
    pub publisher: Pubkey,
    pub version: u32,
    pub merkle_root: [u8; 32],
    pub row_count: u32,
    pub snapshot_ts: i64,
    pub methodology_hash: [u8; 32],
    pub bump: u8,
}

#[event]
pub struct SnapshotPublished {
    pub snapshot: Pubkey,
    pub publisher: Pubkey,
    pub version: u32,
    pub row_count: u32,
    pub merkle_root: [u8; 32],
}

#[event]
pub struct RowVerified {
    pub snapshot: Pubkey,
    pub mint: Pubkey,
    pub index: u32,
    pub row_hash: [u8; 32],
}

#[error_code]
pub enum RegistryError {
    #[msg("Snapshot versions must be positive")]
    InvalidVersion,
    #[msg("Row count must be between 1 and 65,536")]
    InvalidRowCount,
    #[msg("Snapshot time must be a positive Unix timestamp")]
    InvalidTimestamp,
    #[msg("Root and methodology hash must not be zero")]
    EmptyHash,
    #[msg("Row index is outside the snapshot")]
    InvalidIndex,
    #[msg("Proof does not match the snapshot")]
    InvalidProof,
}
