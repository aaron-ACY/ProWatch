package com.huudan.backend;

import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.env.Environment;

@Slf4j
@SpringBootApplication
public class BackendApplication {

  public static void main(String[] args) {
    SpringApplication.run(BackendApplication.class, args);
  }

  @EventListener(ApplicationReadyEvent.class)
  public void onReady(ApplicationReadyEvent event) {
    Environment env = event.getApplicationContext().getEnvironment();
    String port = env.getProperty("local.server.port");
    if (port == null) {
      return;
    }
    if (System.console() != null) {
      System.out.print("\033[H\033[2J");
      System.out.flush();
    }
    String contextPath = env.getProperty("server.servlet.context-path", "");
    String[] activeProfiles = env.getActiveProfiles();
    String profile = activeProfiles.length > 0 ? String.join(", ", activeProfiles) : "default";
    String baseUrl = "http://localhost:" + port + contextPath;

    log.info("============================================================");
    log.info("ProWatch Backend RUNNING");
    log.info("  Profile : {}", profile);
    log.info("  API     : {}", baseUrl);
    log.info("  Health  : {}/actuator/health", baseUrl);
    log.info("  WS      : ws://localhost:{}{}/ws", port, contextPath);
    if (Boolean.parseBoolean(env.getProperty("spring.h2.console.enabled", "false"))) {
      String h2Path = env.getProperty("spring.h2.console.path", "/h2-console");
      log.info("  H2 UI   : {}{}", baseUrl, h2Path);
    }
    log.info("============================================================");
  }
}
