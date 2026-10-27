import { test } from "node:test";
import assert from "node:assert/strict";
import { getVideoPlayerSource } from "./video-player";

test("YouTube variants use a canonical inline player without forwarding input parameters", () => {
  for (const url of [
    "https://www.youtube.com/watch?v=b1kbLwvqugk&list=ignored",
    "https://m.youtube.com/watch?v=b1kbLwvqugk",
    "https://youtu.be/b1kbLwvqugk?t=12",
    "https://youtube.com/shorts/b1kbLwvqugk",
    "https://youtube.com/live/b1kbLwvqugk",
    "https://www.youtube-nocookie.com/embed/b1kbLwvqugk",
  ]) {
    const result = getVideoPlayerSource(url)!;
    assert.equal(result.videoId, "b1kbLwvqugk");
    assert.equal(result.embedUrl, "https://www.youtube-nocookie.com/embed/b1kbLwvqugk?playsinline=1&controls=1&fs=1");
    assert.equal(result.externalUrl, "https://www.youtube.com/watch?v=b1kbLwvqugk");
  }
});

test("Dailymotion remains supported in-app", () => {
  for (const url of ["https://dai.ly/x123abc", "https://www.dailymotion.com/video/x123abc", "https://www.dailymotion.com/embed/video/x123abc"]) {
    assert.equal(getVideoPlayerSource(url)?.embedUrl, "https://www.dailymotion.com/embed/video/x123abc?playsinline=1&controls=1");
  }
});

test("invalid and spoofed URLs cannot become player or fallback URLs", () => {
  for (const url of [
    "javascript:alert(1)", "data:text/html,hello", "//youtube.com/watch?v=b1kbLwvqugk",
    "https://youtube.com.evil.test/watch?v=b1kbLwvqugk",
    "https://youtube.com@evil.test/watch?v=b1kbLwvqugk",
    "https://user:password@youtube.com/watch?v=b1kbLwvqugk",
    "https://youtube.com:8080/watch?v=b1kbLwvqugk",
    "https://youtu.be/short", "https://youtu.be/b1kbLwvqugk/extra",
    "https://youtube.com/watch?v=b1kbLwvqugk&v=replace0001",
    "https://dailymotion.com.evil.test/video/x123abc",
    "https://youtube.com\\@evil.test/watch?v=b1kbLwvqugk",
  ]) assert.equal(getVideoPlayerSource(url), null, url);
});
