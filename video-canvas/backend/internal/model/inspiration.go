package model

type Inspiration struct {
	Key        string `gorm:"primaryKey" json:"key"`
	Name       string `json:"name"`
	Category   string `json:"category"`
	Tags       string `json:"tags"`
	Prompt     string `json:"prompt"`
	Subject    string `json:"subject"`
	Author     string `json:"author"`
	Source     string `json:"source"`
	Cover      string `json:"cover"`
	Status     string `json:"status"`
	Slot       int    `json:"slot"`
	Sort       int    `json:"sort"`
	ReviewedBy uint64 `json:"-"`
	Views      int64  `json:"views"`
	Remixes    int64  `json:"remixes"`
	Favorites  int64  `gorm:"->;-:migration" json:"favorites"`
}

type InspirationFavorite struct {
	UserID uint64 `gorm:"primaryKey;autoIncrement:false"`
	Key    string `gorm:"primaryKey"`
}

type InspirationCommand struct {
	Action     string        `json:"action" binding:"required"`
	Keys       []string      `json:"keys"`
	Items      []Inspiration `json:"items"`
	Authorized bool          `json:"authorized"`
	Slot       int           `json:"slot"`
}
