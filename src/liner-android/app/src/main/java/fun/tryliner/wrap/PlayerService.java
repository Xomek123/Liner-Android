package fun.tryliner.wrap;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

public class PlayerService extends Service {

    static volatile PlayerService instance;
    static volatile android.webkit.WebView webView;

    private static final String LIKE = "fun.tryliner.wrap.TOGGLE_LIKE";
    private static final String CHANNEL = "liner-playback";
    private static final int NOTIFICATION_ID = 4173;

    private MediaSession session;
    private NotificationManager notifications;
    private String title = "Liner";
    private String artist = "";
    private String cover = "";
    private String mediaId = "";
    private volatile Bitmap artwork;
    private volatile String artworkUrl = "";
    private volatile long artworkAt;
    private volatile int artworkGeneration;
    private static final int ARTWORK_EDGE = 384;
    private static final int MAX_ARTWORK_BYTES = 8 * 1024 * 1024;
    private final ThreadPoolExecutor artworkWorker = new ThreadPoolExecutor(1, 1, 0L,
            TimeUnit.MILLISECONDS, new ArrayBlockingQueue<>(1),
            task -> new Thread(task, "liner-artwork"), new ThreadPoolExecutor.DiscardOldestPolicy());
    private boolean playing;
    private boolean loading;
    private boolean canLike;
    private boolean liked;
    private long position;
    private long duration;
    private long lastActionAt;
    private boolean stopping;
    private int actionGeneration;
    private boolean deliveringAction;
    private int snapshotRequest;
    private long snapshotStartedAt;
    private double pageEpoch;
    private long pageSequence;
    // end-of-track watchdog: the page's own "ended" handler needs a live
    // WebView, so a locked phone would just stop at the last second
    private long lastAudibleAt;
    private long endGuardAt;
    private String endGuardKey = "";
    private long endGuardPos;
    private int endGuardHits;
    private String endGuardAttemptKey = "";
    private int endGuardAttempts;
    private boolean userPaused;
    // Only recovery while playback is intended; a user pause owns the player.
    private boolean wantPlayback;
    private long wantSince;
    private long nudgeAt;
    private int nudgeCount;
    private int quietPolls;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Runnable pollTask = new Runnable() {
        @Override
        public void run() {
            if (stopping) return;
            pullSnapshot();
            mainHandler.postDelayed(this, 2000);
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        notifications = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL, "Odtwarzanie", NotificationManager.IMPORTANCE_LOW);
            channel.setShowBadge(false);
            notifications.createNotificationChannel(channel);
        }

        session = new MediaSession(this, "Liner");
        session.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                run("play");
            }

            @Override
            public void onPause() {
                run("pause");
            }

            @Override
            public void onSkipToNext() {
                run("next");
            }

            @Override
            public void onSkipToPrevious() {
                run("previous");
            }

            @Override
            public void onSeekTo(long pos) {
                if (duration <= 0 || mediaId.isEmpty()) return;
                // Reuse the same seek as the in-app slider; don't resume paused audio.
                lastActionAt = SystemClock.elapsedRealtime();
                endGuardHits = 0;
                quietPolls = 0;
                deliverTrackAction("seek", mediaId, Math.max(0L, Math.min(duration, pos)));
            }

            @Override
            public void onCustomAction(String action, android.os.Bundle extras) {
                if (LIKE.equals(action) && canLike) {
                    String id = extras == null ? null : extras.getString("trackId");
                    deliverTrackAction("like", id == null ? mediaId : id, 0L);
                }
            }

            @Override
            public boolean onMediaButtonEvent(Intent intent) {
                // Samsung's Now Bar can send raw transport keys instead of the
                // transport callbacks; take them ourselves so a tap never dies
                if (intent != null && Intent.ACTION_MEDIA_BUTTON.equals(intent.getAction())) {
                    android.view.KeyEvent event = intent.getParcelableExtra(Intent.EXTRA_KEY_EVENT);
                    if (event != null) {
                        int code = event.getKeyCode();
                        boolean known = code == android.view.KeyEvent.KEYCODE_MEDIA_PLAY
                                || code == android.view.KeyEvent.KEYCODE_MEDIA_PAUSE
                                || code == android.view.KeyEvent.KEYCODE_MEDIA_STOP
                                || code == android.view.KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE
                                || code == android.view.KeyEvent.KEYCODE_HEADSETHOOK
                                || code == android.view.KeyEvent.KEYCODE_MEDIA_NEXT
                                || code == android.view.KeyEvent.KEYCODE_MEDIA_PREVIOUS;
                        // consume both DOWN and UP so the default handler cannot
                        // toggle a second time on release
                        if (known && event.getAction() == android.view.KeyEvent.ACTION_DOWN) {
                            switch (code) {
                                case android.view.KeyEvent.KEYCODE_MEDIA_PLAY:
                                    run("play");
                                    return true;
                                case android.view.KeyEvent.KEYCODE_MEDIA_PAUSE:
                                case android.view.KeyEvent.KEYCODE_MEDIA_STOP:
                                    run("pause");
                                    return true;
                                case android.view.KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
                                case android.view.KeyEvent.KEYCODE_HEADSETHOOK:
                                    run(playing || loading ? "pause" : "play");
                                    return true;
                                case android.view.KeyEvent.KEYCODE_MEDIA_NEXT:
                                    run("next");
                                    return true;
                                case android.view.KeyEvent.KEYCODE_MEDIA_PREVIOUS:
                                    run("previous");
                                    return true;
                                default:
                                    break;
                            }
                        }
                        if (known) return true;
                    }
                }
                return super.onMediaButtonEvent(intent);
            }
        });
        session.setFlags(MediaSession.FLAG_HANDLES_MEDIA_BUTTONS
                | MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS);
        session.setActive(true);
        updatePlaybackState();
        startForeground(NOTIFICATION_ID, buildNotification());
        mainHandler.postDelayed(pollTask, 1500);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? null : intent.getAction();
        if (action != null) {
            if (action.equals("play")) run("play");
            else if (action.equals("pause")) run("pause");
            else if (action.equals("next")) run("next");
            else if (action.equals("previous")) run("previous");
            else if (LIKE.equals(action) && canLike && intent.getData() != null) {
                deliverTrackAction("like", intent.getData().getSchemeSpecificPart(), 0L);
            }
        }
        return START_NOT_STICKY;
    }

    private void run(String action) {
        if (stopping) return;
        long now = SystemClock.elapsedRealtime();
        lastActionAt = now;
        quietPolls = 0;
        nudgeCount = 0;
        nudgeAt = 0;
        if ("play".equals(action)) {
            userPaused = false;
            wantPlayback = true;
            wantSince = now;
            applyPlayback(false, true);
        } else if ("pause".equals(action)) {
            rememberPause();
            applyPlayback(false, false);
        }
        // A skip is delivered once. The current track may restart (Previous),
        // change, or leave the queue; a retry must never skip a second time.
        deliver(action, false, ++actionGeneration);
    }

    private void rememberPause() {
        userPaused = true;
        wantPlayback = false;
        wantSince = 0;
        nudgeCount = 0;
        quietPolls = 0;
        lastAudibleAt = 0;
        endGuardHits = 0;
        endGuardKey = "";
    }

    private void deliver(String command, boolean recovery, int generation) {
        android.webkit.WebView view = webView;
        if (stopping || generation != actionGeneration || view == null) return;
        try {
            view.resumeTimers();
        } catch (Exception ignored) {
        }
        if (!recovery) deliveringAction = true;
        try {
            view.evaluateJavascript(
                    "(function(){try{"
                            + "if(window.__linerNativeMedia)return window.__linerNativeMedia('" + command + "',1," + recovery + ");"
                            + "if(!" + recovery + "&&window.__linerMediaAction)window.__linerMediaAction('" + command + "');"
                            + "}catch(e){}})()", value -> {
                        if (!recovery && generation == actionGeneration) deliveringAction = false;
                    });
        } catch (Exception ignored) {
            if (!recovery) deliveringAction = false;
        }
    }

    private void deliverTrackAction(String command, String id, long value) {
        android.webkit.WebView view = webView;
        if (stopping || view == null || mediaId.isEmpty() || !mediaId.equals(id)) return;
        try {
            view.resumeTimers();
            view.evaluateJavascript("window.__linerNativeTrackAction&&window.__linerNativeTrackAction("
                    + JSONObject.quote(command) + "," + JSONObject.quote(id) + "," + value + ")", null);
        } catch (Exception ignored) {
        }
    }

    private void pullSnapshot() {
        android.webkit.WebView view = webView;
        if (view == null || stopping) return;
        long now = SystemClock.elapsedRealtime();
        if (deliveringAction && now - lastActionAt < 2000) return;
        if (snapshotStartedAt != 0 && now - snapshotStartedAt < 5000) return;
        snapshotStartedAt = now;
        final int request = ++snapshotRequest;
        final int generation = actionGeneration;
        try {
            view.evaluateJavascript(
                    "(function(){try{return window.__linerMediaSnapshot?window.__linerMediaSnapshot():'';}catch(e){return '';}}())",
                    value -> {
                        if (request != snapshotRequest) return;
                        snapshotStartedAt = 0;
                        if (value == null || view != webView || generation != actionGeneration) return;
                        try {
                            Object parsed = new org.json.JSONTokener(value).nextValue();
                            if (parsed instanceof String && !((String) parsed).isEmpty()) {
                                applyData(new JSONObject((String) parsed), true);
                            }
                        } catch (Exception ignored) {
                        }
                    });
        } catch (Exception ignored) {
            snapshotStartedAt = 0;
        }
    }

    void update(String json) {
        try {
            JSONObject data = new JSONObject(json);
            // MediaSession is a main-thread object; the page bridge calls this
            // from the JavaBridge thread, where setMetadata can be dropped
            mainHandler.post(() -> applyData(data, false));
        } catch (Exception ignored) {
        }
    }

    private void applyData(JSONObject data, boolean polled) {
        long now = SystemClock.elapsedRealtime();
        if (stopping || (deliveringAction && now - lastActionAt < 2000)) return;
        double epoch = data.optDouble("epoch", 0);
        long sequence = data.optLong("sequence", 0L);
        // Bridge events and evaluateJavascript results arrive on different paths.
        // Never replace a newer snapshot with an older one.
        if (epoch < pageEpoch || (epoch == pageEpoch && sequence > 0 && sequence <= pageSequence)) return;
        pageEpoch = epoch;
        pageSequence = sequence;

        boolean idle = data.optBoolean("idle", false);
        boolean pagePlaying = data.optBoolean("playing", false);
        boolean pageLoading = data.optBoolean("loading", false);
        boolean pageEnded = data.optBoolean("ended", false);
        if (data.optBoolean("userPause", false)) {
            rememberPause();
        } else if (pagePlaying || pageLoading) {
            userPaused = false;
        }
        boolean nextPlaying = pagePlaying && !userPaused;
        boolean nextLoading = pageLoading && !userPaused && !nextPlaying;
        long nextPosition = data.optLong("pos", 0L);
        long nextDuration = data.optLong("dur", 0L);
        String nextId = data.optString("id", "").trim();
        String nextTitle = data.optString("title", "").trim();
        String nextArtist = data.optString("artist", "").trim();
        String nextCover = data.optString("cover", "").trim();

        if (!idle && nextId.isEmpty() && nextTitle.isEmpty()) {
            // A transient empty reading during a source change is not a new track.
            nextId = mediaId;
            nextTitle = title;
            nextArtist = artist;
            nextCover = cover;
            if (nextDuration <= 0) nextDuration = duration;
        }
        boolean trackChanged = !nextId.equals(mediaId)
                || (nextId.isEmpty() && !nextTitle.isEmpty() && !nextTitle.equals(title));
        if (idle || trackChanged) {
            lastAudibleAt = 0;
            endGuardHits = 0;
            endGuardKey = "";
            quietPolls = 0;
            nudgeCount = 0;
            nudgeAt = 0;
            wantSince = wantPlayback ? now : 0;
        }
        if (idle) {
            wantPlayback = false;
        } else if (nextPlaying) {
            lastAudibleAt = now;
            wantPlayback = true;
            wantSince = 0;
            quietPolls = 0;
            nudgeCount = 0;
            endGuardHits = 0;
            endGuardKey = "";
        }
        if (!idle && !trackChanged && nextDuration <= 0) nextDuration = duration;
        if (nextTitle.isEmpty()) nextTitle = "Liner";
        boolean coverChanged = !nextCover.equals(cover);
        boolean metadataChanged = !nextTitle.equals(title) || !nextArtist.equals(artist)
                || nextDuration != duration || coverChanged || !nextId.equals(mediaId);
        boolean stateChanged = nextPlaying != playing || nextLoading != loading;
        boolean positionChanged = nextPosition != position;
        boolean nextCanLike = !idle && !nextId.isEmpty() && data.optBoolean("canLike");
        boolean nextLiked = nextCanLike && data.optBoolean("liked");
        boolean likesChanged = nextCanLike != canLike || nextLiked != liked;
        boolean seekabilityChanged = (nextDuration > 0 && !nextId.isEmpty())
                != (duration > 0 && !mediaId.isEmpty());
        canLike = nextCanLike;
        liked = nextLiked;
        title = nextTitle;
        artist = nextArtist;
        cover = nextCover;
        mediaId = nextId;
        playing = nextPlaying;
        loading = nextLoading;
        position = nextPosition;
        duration = nextDuration;

        if (coverChanged) loadArtwork(nextCover);
        if (metadataChanged && session != null) session.setMetadata(buildMetadata());
        if (stateChanged || positionChanged || trackChanged || likesChanged || seekabilityChanged) updatePlaybackState();
        if (metadataChanged || stateChanged || likesChanged) postNotification();

        // Only the fixed-rate native poll can count quiet/end samples. Push
        // events still update metadata/state immediately, but cannot stack hits.
        if (polled) {
            if (idle || playing || loading || userPaused) quietPolls = 0;
            else quietPolls++;
            maybeAutoAdvance(pageEnded);
            guardPlayback(pageEnded);
        }
    }

    // When the phone is locked the hidden page stops getting its own "ended"
    // event, so the song sits at 0:00 of the last second forever. This service
    // is awake anyway (it polls every 2 s for the Now Bar), so it notices a
    // track that stopped right at its end and presses next itself.
    private void maybeAutoAdvance(boolean pageEnded) {
        long now = SystemClock.elapsedRealtime();
        if (playing || loading || userPaused || !wantPlayback) {
            lastAudibleAt = now;
            endGuardHits = 0;
            endGuardKey = "";
            return;
        }
        // "paused near the end" is not "finished": the media element's own ended
        // flag is the strong signal. Streams that report no duration still end
        // properly, and if a hidden page never delivers the event, a position
        // parked in the final second (checked over more polls) is the fallback.
        boolean strongEnd = pageEnded;
        boolean nearEnd = duration > 1200 && position >= duration - 1200;
        if (!strongEnd && !nearEnd) {
            endGuardHits = 0;
            endGuardKey = "";
            return;
        }
        // only a track that was really audible a moment ago can end by itself
        if (lastAudibleAt == 0 || now - lastAudibleAt > 25000) return;
        // a fresh user action (pause, seek, skip) owns the player for a while
        if (now - lastActionAt < 5000) return;
        // one auto-advance per track ending, even if the next load takes time
        if (now - endGuardAt < 12000) return;
        String key = mediaId.isEmpty() ? "title:" + title : mediaId;
        if (!key.equals(endGuardAttemptKey)) {
            endGuardAttemptKey = key;
            endGuardAttempts = 0;
        }
        // nothing left to play (end of the queue): do not poke the page forever
        if (endGuardAttempts >= 2) return;
        if (key.equals(endGuardKey) && position == endGuardPos) {
            endGuardHits++;
        } else {
            endGuardKey = key;
            endGuardPos = position;
            endGuardHits = 1;
        }
        // wait for a second poll so a momentary gap between two tracks does
        // not look like the end of the world; a position-only guess waits longer
        if (endGuardHits < (strongEnd ? 2 : 3)) return;
        endGuardAt = now;
        endGuardHits = 0;
        endGuardKey = "";
        lastAudibleAt = 0;
        endGuardAttempts++;
        run("autoNext");
    }

    // A track that ended by itself is followed by a source that a hidden page
    // very often leaves loaded and stopped: the app's own state still says
    // "playing", so nothing else ever asks again. The service is awake anyway
    // (it polls for the Now Bar), so while playback is wanted and the page
    // reports silence it presses play on its own clock. Early attempts catch a
    // source that is still loading, later ones the stream that finally attached.
    private void guardPlayback(boolean pageEnded) {
        if (stopping || !wantPlayback || userPaused || playing || loading || pageEnded) return;
        long now = SystemClock.elapsedRealtime();
        if (quietPolls < 2) return;
        // never fight a finger: a tap (pause, seek, skip) owns the player for a bit
        if (now - lastActionAt < 2500) return;
        if (wantSince == 0) wantSince = now;
        if (now - wantSince > 90000) return;
        if (nudgeCount >= 14) return;
        if (now < nudgeAt) return;
        nudgeCount++;
        nudgeAt = now + (nudgeCount <= 5 ? 2500 : 6000);
        deliver("play", true, actionGeneration);
    }

    private void loadArtwork(final String url) {
        long now = SystemClock.elapsedRealtime();
        if (url.equals(artworkUrl) && (artwork != null || now - artworkAt < 8000)) return;
        final int generation = ++artworkGeneration;
        artwork = null;
        artworkUrl = url;
        artworkAt = now;
        artworkWorker.getQueue().clear();
        if (url.isEmpty() || stopping) return;
        artworkWorker.execute(() -> {
            Bitmap bitmap = null;
            for (int attempt = 0; attempt < 3 && bitmap == null; attempt++) {
                if (generation != artworkGeneration) return;
                bitmap = fetchArtwork(url, generation);
                if (bitmap == null && attempt < 2 && generation == artworkGeneration) {
                    try {
                        Thread.sleep(1200);
                    } catch (InterruptedException stop) {
                        return;
                    }
                }
            }
            final Bitmap result = bitmap;
            mainHandler.post(() -> {
                if (generation != artworkGeneration || stopping) {
                    if (result != null) result.recycle();
                    return;
                }
                artwork = result;
                artworkAt = SystemClock.elapsedRealtime();
                if (session != null) session.setMetadata(buildMetadata());
                postNotification();
            });
        });
    }

    private Bitmap fetchArtwork(String url, int generation) {
        File temp = null;
        HttpURLConnection connection = null;
        try {
            String resolved = url;
            if (!resolved.startsWith("http://") && !resolved.startsWith("https://")) {
                resolved = "http://127.0.0.1:" + LocalServer.PORT
                        + (resolved.startsWith("/") ? resolved : "/" + resolved);
            }
            connection = (HttpURLConnection) new URL(resolved).openConnection();
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(10000);
            connection.setInstanceFollowRedirects(true);
            connection.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) Liner");
            String cookie = cookieFor(resolved);
            if (!cookie.isEmpty()) connection.setRequestProperty("Cookie", cookie);
            if (connection.getContentLengthLong() > MAX_ARTWORK_BYTES) return null;
            temp = File.createTempFile("cover-", ".img", getCacheDir());
            long deadline = SystemClock.elapsedRealtime() + 12000;
            try (InputStream in = connection.getInputStream(); FileOutputStream out = new FileOutputStream(temp)) {
                byte[] buffer = new byte[8192];
                int size = 0;
                int read;
                while ((read = in.read(buffer)) != -1) {
                    size += read;
                    if (size > MAX_ARTWORK_BYTES || generation != artworkGeneration
                            || SystemClock.elapsedRealtime() > deadline) return null;
                    out.write(buffer, 0, read);
                }
            }
            if (generation != artworkGeneration) return null;
            BitmapFactory.Options options = new BitmapFactory.Options();
            options.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(temp.getPath(), options);
            if (options.outWidth <= 0 || options.outHeight <= 0) return null;
            int max = Math.max(options.outWidth, options.outHeight);
            options.inSampleSize = 1;
            while (max / options.inSampleSize >= 2 * ARTWORK_EDGE) options.inSampleSize *= 2;
            options.inJustDecodeBounds = false;
            Bitmap bitmap = BitmapFactory.decodeFile(temp.getPath(), options);
            if (bitmap == null) return null;
            max = Math.max(bitmap.getWidth(), bitmap.getHeight());
            if (max <= ARTWORK_EDGE) return bitmap;
            float scale = (float) ARTWORK_EDGE / max;
            Bitmap scaled = Bitmap.createScaledBitmap(bitmap,
                    Math.max(1, Math.round(bitmap.getWidth() * scale)),
                    Math.max(1, Math.round(bitmap.getHeight() * scale)), true);
            if (scaled != bitmap) bitmap.recycle();
            return scaled;
        } catch (Exception ignored) {
            return null;
        } finally {
            if (connection != null) connection.disconnect();
            if (temp != null) temp.delete();
        }
    }

    private static String cookieFor(String url) {
        try {
            java.net.URL parsed = new java.net.URL(url);
            String cookie = android.webkit.CookieManager.getInstance()
                    .getCookie(parsed.getProtocol() + "://" + parsed.getHost() + "/");
            return cookie == null ? "" : cookie;
        } catch (Exception e) {
            return "";
        }
    }

    private void applyPlayback(boolean nextPlaying, boolean nextLoading) {
        if (playing == nextPlaying && loading == nextLoading) return;
        playing = nextPlaying;
        loading = nextLoading;
        updatePlaybackState();
        postNotification();
    }

    private void updatePlaybackState() {
        if (session == null) return;
        long actions = PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE
                | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_SKIP_TO_NEXT
                | PlaybackState.ACTION_SKIP_TO_PREVIOUS;
        if (duration > 0 && !mediaId.isEmpty()) actions |= PlaybackState.ACTION_SEEK_TO;
        PlaybackState.Builder state = new PlaybackState.Builder().setActions(actions)
                .setState(playing ? PlaybackState.STATE_PLAYING
                                : loading ? PlaybackState.STATE_BUFFERING : PlaybackState.STATE_PAUSED,
                        position, playing ? 1f : 0f);
        if (canLike) {
            android.os.Bundle extras = new android.os.Bundle();
            extras.putString("trackId", mediaId);
            state.addCustomAction(new PlaybackState.CustomAction.Builder(LIKE, likeLabel(), likeIcon())
                    .setExtras(extras).build());
        }
        session.setPlaybackState(state.build());
    }

    private int likeIcon() {
        return liked ? R.drawable.ic_track_liked : R.drawable.ic_track_like;
    }

    private String likeLabel() {
        return getString(liked ? R.string.media_unlike : R.string.media_like);
    }

    private String line() {
        if (artist.isEmpty()) return title;
        return title + " \u2022 " + artist;
    }

    private MediaMetadata buildMetadata() {
        MediaMetadata.Builder builder = new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, title)
                .putString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE, title)
                .putString(MediaMetadata.METADATA_KEY_ALBUM, "Liner")
                .putLong(MediaMetadata.METADATA_KEY_DURATION, duration);
        // the system keys its cached Now Bar card by media id; leaving it out made
        // Samsung keep the artwork of the first song even after the track changed
        if (!mediaId.isEmpty()) {
            builder.putString(MediaMetadata.METADATA_KEY_MEDIA_ID, mediaId);
        }
        // the system prints ARTIST as the lower line of the Now Bar; without it
        // Samsung fell back to "Nieznany" even though the song row had the name
        if (!artist.isEmpty()) {
            builder.putString(MediaMetadata.METADATA_KEY_ARTIST, artist);
            builder.putString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE, artist);
        }
        if (artwork != null) {
            builder.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, artwork);
            builder.putBitmap(MediaMetadata.METADATA_KEY_ART, artwork);
            builder.putBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON, artwork);
        }
        if (!cover.isEmpty()) {
            builder.putString(MediaMetadata.METADATA_KEY_ALBUM_ART_URI, cover);
            builder.putString(MediaMetadata.METADATA_KEY_ART_URI, cover);
            builder.putString(MediaMetadata.METADATA_KEY_DISPLAY_ICON_URI, cover);
        }
        return builder.build();
    }

    static void refresh() {
        PlayerService service = instance;
        if (service == null) return;
        service.updatePlaybackState();
        service.postNotification();
    }

    private void postNotification() {
        if (notifications == null) return;
        Notification notification = buildNotification();
        if (notification == null) return;
        try {
            notifications.notify(NOTIFICATION_ID, notification);
        } catch (Exception ignored) {
        }
    }

    private void shutdown() {
        shutdown(false);
    }

    private void shutdown(boolean quitProcess) {
        if (stopping) return;
        stopping = true;
        ++artworkGeneration;
        artworkWorker.shutdownNow();
        mainHandler.removeCallbacksAndMessages(null);
        try {
            stopForeground(STOP_FOREGROUND_REMOVE);
        } catch (Exception ignored) {
        }
        if (notifications != null) {
            try {
                notifications.cancel(NOTIFICATION_ID);
                notifications.cancelAll();
            } catch (Exception ignored) {
            }
        }
        if (session != null) {
            try {
                // drop the media controls (Now Bar) instead of leaving a resumable session
                session.setPlaybackState(new PlaybackState.Builder()
                        .setActions(0)
                        .setState(PlaybackState.STATE_STOPPED, 0L, 0f)
                        .build());
                session.setActive(false);
                session.release();
            } catch (Exception ignored) {
            }
            session = null;
        }
        instance = null;
        webView = null;
        stopSelf();
        if (quitProcess) quitProcessSoon();
    }

    // swipe-away must leave nothing behind: no foreground service, no media session,
    // no process holding a hidden WebView with audio
    static void quitProcessSoon() {
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            try {
                android.os.Process.killProcess(android.os.Process.myPid());
            } catch (Exception ignored) {
            }
        }, 400);
    }

    private Notification buildNotification() {
        if (session == null || stopping) return null;
        PendingIntent open = PendingIntent.getActivity(this, 0,
                new Intent(this, MainActivity.class)
                        .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        // The legacy compact card has three slots. Keep Play/Pause and Next,
        // with Like last when available. Expanded and session transport keep Previous.
        Notification.MediaStyle style = new Notification.MediaStyle()
                .setMediaSession(session.getSessionToken())
                .setShowActionsInCompactView(canLike ? new int[]{1, 2, 3} : new int[]{0, 1, 2});

        Notification.Builder builder = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(android.R.drawable.ic_media_play)
                .setContentTitle(title)
                .setContentText(artist)
                .setContentIntent(open)
                .setOngoing(playing)
                .setOnlyAlertOnce(true)
                .setShowWhen(false)
                .setCategory(Notification.CATEGORY_TRANSPORT)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setStyle(style);
        // pass the bitmap even when it is null: a new song must not inherit the
        // previous large icon from the card the system already has on screen
        builder.setLargeIcon(artwork);

        builder.addAction(action(android.R.drawable.ic_media_previous, "Poprzedni", "previous", 1));
        boolean canPause = playing || loading;
        builder.addAction(action(canPause ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
                canPause ? "Pauza" : "Odtwarzaj", canPause ? "pause" : "play", 2));
        builder.addAction(action(android.R.drawable.ic_media_next, "Następny", "next", 3));
        if (canLike) {
            Intent like = new Intent(this, PlayerService.class).setAction(LIKE)
                    .setData(android.net.Uri.fromParts("liner-track", mediaId, null));
            PendingIntent reply = PendingIntent.getService(this, 4, like, PendingIntent.FLAG_IMMUTABLE);
            builder.addAction(new Notification.Action.Builder(likeIcon(), likeLabel(), reply).build());
        }

        return builder.build();
    }

    private Notification.Action action(int icon, String label, String command, int code) {
        PendingIntent intent = PendingIntent.getService(this, code,
                new Intent(this, PlayerService.class).setAction(command),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Action.Builder(icon, label, intent).build();
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        shutdown(true);
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        shutdown();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
