package main

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"strings"

	"video-canvas/internal/model"
	"video-canvas/internal/repository"
	"video-canvas/internal/service"

	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

func main() {
	apply := flag.Bool("apply", false, "write pending rows to the local database")
	root := flag.String("images", "", "local image directory")
	flag.Parse()
	var rows []model.Inspiration
	if err := json.NewDecoder(os.Stdin).Decode(&rows); err != nil || len(rows) == 0 {
		log.Fatal("invalid case list")
	}
	for _, row := range rows {
		name := strings.TrimPrefix(row.Cover, "/images/")
		if !strings.HasPrefix(row.Key, "awesome:") || !filepath.IsLocal(name) || filepath.Base(name) != name || *root == "" {
			log.Fatal("invalid source")
		}
		info, err := os.Lstat(filepath.Join(*root, name))
		if err != nil || !info.Mode().IsRegular() {
			log.Fatal("missing image: ", name)
		}
	}
	if !*apply {
		log.Printf("verified %d files", len(rows))
		return
	}
	db, err := gorm.Open(postgres.Open("host=127.0.0.1 port=55432 user=postgres dbname=postgres sslmode=disable"), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		log.Fatal("database unavailable")
	}
	repo := repository.InspirationRepository{DB: db}
	var existing []string
	if err = db.Model(&model.Inspiration{}).Pluck("key", &existing).Error; err != nil {
		log.Fatal("catalog unavailable")
	}
	known := make(map[string]bool)
	for _, key := range existing {
		known[key] = true
	}
	var added int64
	for _, row := range rows {
		if known[row.Key] {
			continue
		}
		count, err := insert(context.Background(), &repo, *root, row)
		if err != nil {
			log.Fatalf("%s: %v", row.Key, err)
		}
		added += count
	}
	log.Printf("added %d pending, skipped %d", added, int64(len(rows))-added)
}

func insert(ctx context.Context, repo *repository.InspirationRepository, root string, row model.Inspiration) (int64, error) {
	file := filepath.Join(root, filepath.Base(row.Cover))
	image, err := exec.CommandContext(ctx, "magick", file+"[0]", "-auto-orient", "-resize", "1440x1440>", "-strip", "-quality", "82", "webp:-").Output()
	if err != nil {
		return 0, fmt.Errorf("convert: %w", err)
	}
	row.Cover = "data:image/webp;base64," + base64.StdEncoding.EncodeToString(image)
	cmd := model.InspirationCommand{Action: "import", Items: []model.Inspiration{row}}
	if err = service.ValidateInspiration(&cmd); err != nil {
		return 0, err
	}
	return repo.Apply(ctx, 0, &cmd)
}
