import React, { useState } from 'react';
import { CheckCircle2, ExternalLink, Globe2, Save, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useFirebaseAuth } from '../context/FirebaseAuthContext';
import { saveUserSocialProfile } from '../lib/firebaseForum';
import { AuthorCommunityRole, SocialHandlesMap, UserSocialProfile } from '../types';
import {
  resolvePlatformProfileUrl,
  sanitizeSocialHandlesMap,
  SOCIAL_PLATFORMS,
} from '../utils/socialPlatforms';

interface SocialChannelsModalProps {
  onClose: () => void;
  onSaved?: (profile: UserSocialProfile) => void;
}

export const SocialChannelsModal: React.FC<SocialChannelsModalProps> = ({
  onClose,
  onSaved,
}) => {
  const { t, userSocialProfile, updateUserSocialProfile, farmLocation } = useApp();
  const { user } = useFirebaseAuth();

  const [role, setRole] = useState<AuthorCommunityRole>(userSocialProfile.role || 'farmer');
  const [regionLabel, setRegionLabel] = useState<string>(
    userSocialProfile.regionLabel || farmLocation.address.split(',')[0] || t('countryVietnam')
  );
  const [specialtyInput, setSpecialtyInput] = useState<string>(
    (userSocialProfile.specialtyCrops || []).join(', ')
  );
  const [bio, setBio] = useState<string>(userSocialProfile.bio || '');
  const [handles, setHandles] = useState<SocialHandlesMap>({
    ...(userSocialProfile.socialChannels || {}),
  });
  const [autoCrossPost, setAutoCrossPost] = useState<boolean>(
    userSocialProfile.autoCrossPost !== false
  );
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [savedToast, setSavedToast] = useState<boolean>(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);

    const cleanedProfile: UserSocialProfile = {
      uid: user?.uid,
      role,
      regionLabel: regionLabel.trim() || t('countryVietnam'),
      bio: bio.trim().slice(0, 280),
      specialtyCrops: specialtyInput
        .split(',')
        .map(s => s.trim())
        .filter(Boolean)
        .slice(0, 6),
      socialChannels: sanitizeSocialHandlesMap(handles),
      autoCrossPost,
    };

    updateUserSocialProfile(cleanedProfile);

    if (user) {
      try {
        await saveUserSocialProfile(user, cleanedProfile);
      } catch (err) {
        console.warn('Firestore social profile sync skipped:', err);
      }
    }

    setIsSaving(false);
    setSavedToast(true);
    onSaved?.(cleanedProfile);
    window.setTimeout(() => {
      setSavedToast(false);
      onClose();
    }, 800);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-zinc-900 rounded-3xl p-5 sm:p-6 max-w-2xl w-full border border-zinc-200 dark:border-zinc-800 shadow-2xl space-y-5 my-6 max-h-[90vh] overflow-y-auto"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-zinc-100 dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Globe2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-black text-sm sm:text-base text-zinc-900 dark:text-zinc-100">
                {t('socialChannelsTitle')}
              </h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {t('socialChannelsSubtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('forumModalCancelBtn')}
            className="p-1.5 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4 text-xs">
          {/* Role & Region */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="font-bold block mb-1 text-zinc-800 dark:text-zinc-200">
                {t('socialRoleLabel')}
              </label>
              <select
                value={role}
                onChange={e => setRole(e.target.value as AuthorCommunityRole)}
                className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 font-semibold"
              >
                <option value="farmer">{t('forumRoleFarmer')}</option>
                <option value="expert">{t('forumRoleExpert')}</option>
                <option value="gardener">{t('forumRoleGardener')}</option>
              </select>
            </div>

            <div>
              <label className="font-bold block mb-1 text-zinc-800 dark:text-zinc-200">
                {t('socialRegionLabel')}
              </label>
              <input
                type="text"
                value={regionLabel}
                onChange={e => setRegionLabel(e.target.value)}
                maxLength={120}
                className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div>
              <label className="font-bold block mb-1 text-zinc-800 dark:text-zinc-200">
                {t('socialCropsLabel')}
              </label>
              <input
                type="text"
                value={specialtyInput}
                onChange={e => setSpecialtyInput(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
              />
            </div>
          </div>

          <div>
            <label className="font-bold block mb-1 text-zinc-800 dark:text-zinc-200">
              {t('socialBioLabel')}
            </label>
            <textarea
              rows={2}
              maxLength={280}
              value={bio}
              onChange={e => setBio(e.target.value)}
              placeholder={t('socialBioPlaceholder')}
              className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
            />
          </div>

          {/* 7 Social Platform Inputs */}
          <div className="space-y-2.5 pt-2 border-t border-zinc-100 dark:border-zinc-800">
            <div>
              <h4 className="font-extrabold text-xs text-zinc-900 dark:text-zinc-100">
                {t('socialHandlesHeading')}
              </h4>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {t('socialHandlesHint')}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {SOCIAL_PLATFORMS.map(platform => {
                const value = handles[platform.id] || '';
                const previewHref = resolvePlatformProfileUrl(platform.id, value);
                return (
                  <div
                    key={platform.id}
                    className="p-2.5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/50 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-bold text-zinc-800 dark:text-zinc-100">
                        <span
                          className={`w-5 h-5 rounded-md flex items-center justify-center text-[9px] font-black ${platform.brandClass}`}
                        >
                          {platform.shortCode}
                        </span>
                        <span>{platform.name}</span>
                      </span>
                      {previewHref && (
                        <a
                          href={previewHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                        >
                          <span>{t('socialOpenProfileLink')}</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      )}
                    </div>
                    <input
                      type="text"
                      value={value}
                      onChange={e =>
                        setHandles(prev => ({
                          ...prev,
                          [platform.id]: e.target.value,
                        }))
                      }
                      placeholder={platform.placeholderHandle}
                      maxLength={160}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 text-[11px]"
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Auto attach toggle */}
          <label className="flex items-center gap-2.5 p-3 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900 cursor-pointer">
            <input
              type="checkbox"
              checked={autoCrossPost}
              onChange={e => setAutoCrossPost(e.target.checked)}
              className="rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
            />
            <span className="font-semibold text-zinc-800 dark:text-zinc-200">
              {t('socialAutoCrossPostLabel')}
            </span>
          </label>

          {savedToast && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-bold">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{t('socialProfileSavedToast')}</span>
            </div>
          )}

          <div className="flex items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 font-bold cursor-pointer hover:bg-zinc-200 dark:hover:bg-zinc-700"
            >
              {t('forumModalCancelBtn')}
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{t('socialSaveProfileBtn')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
